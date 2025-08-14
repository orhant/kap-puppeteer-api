/**
 * Advanced Puppeteer scraper API with PDF generation, screenshot capabilities, and NestJS support.
 * Direct call examples are located at the file bottom.
 *
 * @author Lukasz Frankowski
 * @version 3.0.0
 */

const packageInfo = require('./package.json');
const puppeteer = require('puppeteer-core');
const { Command } = require('commander');
const program = new Command();

/**
 * Default browser launch options
 */
const DEFAULT_BROWSER_OPTIONS = {
    executablePath: '/usr/bin/chromium-browser',
    headless: 'new',
    args: [
        '--no-sandbox',
        '--disable-gpu',
        '--disable-dev-shm-usage',
        '--disable-setuid-sandbox',
        '--no-first-run',
        '--no-zygote',
        '--disable-extensions',
        '--disable-background-timer-throttling',
        '--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding',
        '--disable-features=TranslateUI',
        '--disable-ipc-flooding-protection',
        '--disable-web-security',
        '--disable-features=VizDisplayCompositor'
    ]
};

/**
 * Starts the browser and returns the content when element appears.
 *
 * @param {string} url URL to fetch
 * @param {string} selector CSS selector to check if element appeared, if empty returns immediately after page is loaded
 * @param {string} sessionId Session identifier for logging
 * @param {boolean} returnFullPage Whether to return full page content or just selected elements
 * @return {Promise<string>} HTML content after element appeared
 */
async function scrape({url, selector}, sessionId = "local", returnFullPage = false) {

    return new Promise(async (resolve, reject) => {
        let browser;
        let page;

        try {
            if (sessionId) console.log(`[${sessionId}]`, 'starting chrome browser');
            browser = await puppeteer.launch(DEFAULT_BROWSER_OPTIONS);

            let j = 0;
            page = await browser.newPage();
            if (process.env.USER_AGENT) {
                page.setUserAgent(process.env.USER_AGENT);
            }

            async function stop() {
                if (i) {
                    if (sessionId) console.log(`[${sessionId}]`, 'clearing refresh interval');
                    clearInterval(i);
                }
                if (sessionId) console.log(`[${sessionId}]`, 'closing chrome browser');
                try {
                    await page.close();
                    await browser.close();
                } catch (e) {
                    console.error(`[${sessionId}]`, `puppeteer error: ${e.message}`);
                }
            }

            async function check() {
                // Support multiple selectors separated by comma
                const selectors = selector.split(',').map(s => s.trim()).filter(s => s.length > 0);
                let foundElements = [];
                let usedSelector = '';

                // Try each selector until we find elements
                for (const sel of selectors) {
                    try {
                        const elements = await page.$$(sel);
                        if (elements.length > 0) {
                            foundElements = elements;
                            usedSelector = sel;
                            break;
                        }
                    } catch (e) {
                        if (sessionId) console.log(`[${sessionId}]`, `Selector failed: ${sel} - ${e.message}`);
                    }
                }

                if (foundElements.length) {
                    if (sessionId) console.log(`[${sessionId}]`, `element with selector: '${usedSelector}' appeared, resolving content`);
                    if (returnFullPage) {
                        resolve(await page.content());
                    } else {
                        const elementContents = (await Promise.all(
                          foundElements.map(element => page.evaluate(el => el.outerHTML, element))
                        )).join("\n");
                        resolve(elementContents);
                    }
                    await stop();
                } else if (++j === 60) { // 60 secs timeout
                    if (sessionId) console.log(`[${sessionId}]`, `element with selectors: '${selectors.join(', ')}' didn't appear, timeout`);
                    reject([404, 'didn\'t appear']);
                    await stop();
                }
            }

            let i = null, k = null;
            page.once('load', async () => {
                if (k) {
                    if (sessionId) console.log(`[${sessionId}]`, 'clearing wait for page load timeout');
                    clearTimeout(k);
                }

                if (selector) {
                    const selectors = selector.split(',').map(s => s.trim()).filter(s => s.length > 0);
                    if (sessionId) console.log(`[${sessionId}]`, `page loaded; looking for selector(s): '${selectors.join(', ')}'. setting 1000 ms refresh interval`);
                    i = setInterval(check, 1000);
                } else {
                    if (sessionId) console.log(`[${sessionId}]`, `page loaded; resolving content immediately`);
                    resolve(await page.content());
                    await stop();
                }
            });

            if (sessionId) console.log(`[${sessionId}]`, `going to: ${url}`);
            try {
                await page.goto(url);
            } catch (e) {
                if (sessionId) console.error(`[${sessionId}]`, `error: ${e.message}, but continue to wait for onload yet another time`);
                k = setTimeout(async () => {
                    if (page) await page.close();
                    if (browser) await browser.close();
                    reject([503, 'pageload timeout']);
                }, 30000);
            }
        } catch(e) {
            console.error(`[${sessionId}]`, `puppeteer error: ${e.message}`);
            if (page) await page.close();
            if (browser) await browser.close();
            reject([500, `puppeteer error: ${e.message}`]);
        }

    });

}

/**
 * Generates PDF from URL
 *
 * @param {string} url URL to convert to PDF
 * @param {Object} options PDF generation options
 * @param {string} sessionId Session identifier for logging
 * @return {Promise<Buffer>} PDF buffer
 */
async function generatePDF({url, options = {}}, sessionId = "local") {
    return new Promise(async (resolve, reject) => {
        try {
            if (sessionId) console.log(`[${sessionId}]`, 'starting chrome browser for PDF generation');
            const browser = await puppeteer.launch(DEFAULT_BROWSER_OPTIONS);

            const page = await browser.newPage();
            if (process.env.USER_AGENT) {
                await page.setUserAgent(process.env.USER_AGENT);
            }

            // Set viewport for consistent rendering
            await page.setViewport({ width: 1920, height: 1080 });

            if (sessionId) console.log(`[${sessionId}]`, `navigating to: ${url}`);
            await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });

            // Default PDF options
            const pdfOptions = {
                format: 'A4',
                printBackground: true,
                margin: {
                    top: '1cm',
                    right: '1cm',
                    bottom: '1cm',
                    left: '1cm'
                },
                ...options
            };

            if (sessionId) console.log(`[${sessionId}]`, 'generating PDF');
            const pdf = await page.pdf(pdfOptions);

            await page.close();
            await browser.close();

            if (sessionId) console.log(`[${sessionId}]`, `PDF generated successfully, size: ${pdf.length} bytes`);
            resolve(pdf);

        } catch (e) {
            console.error(`[${sessionId}]`, `PDF generation error: ${e.message}`);
            reject([500, `PDF generation error: ${e.message}`]);
        }
    });
}

/**
 * Takes screenshot of URL
 *
 * @param {string} url URL to take screenshot of
 * @param {Object} options Screenshot options
 * @param {string} sessionId Session identifier for logging
 * @return {Promise<Buffer>} Screenshot buffer
 */
async function takeScreenshot({url, options = {}}, sessionId = "local") {
    return new Promise(async (resolve, reject) => {
        try {
            if (sessionId) console.log(`[${sessionId}]`, 'starting chrome browser for screenshot');
            const browser = await puppeteer.launch(DEFAULT_BROWSER_OPTIONS);

            const page = await browser.newPage();
            if (process.env.USER_AGENT) {
                await page.setUserAgent(process.env.USER_AGENT);
            }

            // Set viewport
            const viewport = {
                width: options.width || 1920,
                height: options.height || 1080
            };
            await page.setViewport(viewport);

            if (sessionId) console.log(`[${sessionId}]`, `navigating to: ${url}`);
            await page.goto(url, { waitUntil: 'networkidle0', timeout: 30000 });

            // Wait for selector if provided
            if (options.selector) {
                if (sessionId) console.log(`[${sessionId}]`, `waiting for selector: ${options.selector}`);
                await page.waitForSelector(options.selector, { timeout: 10000 });
            }

            // Default screenshot options
            const screenshotOptions = {
                type: 'png',
                fullPage: true,
                ...options
            };

            if (sessionId) console.log(`[${sessionId}]`, 'taking screenshot');
            const screenshot = await page.screenshot(screenshotOptions);

            await page.close();
            await browser.close();

            if (sessionId) console.log(`[${sessionId}]`, `screenshot taken successfully, size: ${screenshot.length} bytes`);
            resolve(screenshot);

        } catch (e) {
            console.error(`[${sessionId}]`, `screenshot error: ${e.message}`);
            reject([500, `screenshot error: ${e.message}`]);
        }
    });
}

/**
 * Advanced render function for NestJS applications
 *
 * @param {string} url URL to render
 * @param {Object} options Render options
 * @param {string} sessionId Session identifier for logging
 * @return {Promise<Object>} Render result with content, metadata, and performance info
 */
async function renderNestJS({url, options = {}}, sessionId = "local") {
    return new Promise(async (resolve, reject) => {
        try {
            if (sessionId) console.log(`[${sessionId}]`, 'starting chrome browser for NestJS rendering');
            const browser = await puppeteer.launch(DEFAULT_BROWSER_OPTIONS);

            const page = await browser.newPage();
            if (process.env.USER_AGENT) {
                await page.setUserAgent(process.env.USER_AGENT);
            }

            // Set viewport
            await page.setViewport({
                width: options.width || 1920,
                height: options.height || 1080
            });

            // Block unnecessary resources for faster loading
            await page.setRequestInterception(true);
            page.on('request', (req) => {
                const resourceType = req.resourceType();
                if (resourceType === 'image' || resourceType === 'font' || resourceType === 'media') {
                    req.abort();
                } else {
                    req.continue();
                }
            });

            // Performance monitoring
            const startTime = Date.now();

            if (sessionId) console.log(`[${sessionId}]`, `navigating to NestJS app: ${url}`);

            const response = await page.goto(url, {
                waitUntil: options.waitUntil || 'domcontentloaded', // Much faster than networkidle0
                timeout: options.timeout || 15000
            });

            // Wait for specific elements if provided
            if (options.waitForSelector) {
                if (sessionId) console.log(`[${sessionId}]`, `waiting for selector: ${options.waitForSelector}`);
                await page.waitForSelector(options.waitForSelector, { timeout: 3000 });
            } else {
                // Minimal wait for dynamic content
                await new Promise(resolve => setTimeout(resolve, 500));
                if (sessionId) console.log(`[${sessionId}]`, `waited for dynamic content to load`);
            }

            // Execute custom JavaScript if provided
            if (options.executeScript) {
                if (sessionId) console.log(`[${sessionId}]`, 'executing custom script');
                await page.evaluate(options.executeScript);
            }

            // Get page content with selector support
            let content;
            if (options.selector) {
                if (sessionId) console.log(`[${sessionId}]`, `extracting content with selector: ${options.selector}`);
                try {
                    // Support multiple selectors separated by comma
                    const selectors = options.selector.split(',').map(s => s.trim()).filter(s => s.length > 0);
                    if (sessionId) console.log(`[${sessionId}]`, `processing ${selectors.length} selector(s): ${selectors.join(', ')}`);

                    // Wait for any of the selectors to appear (very quick timeout)
                    for (const sel of selectors) {
                        try {
                            await page.waitForSelector(sel, { timeout: 1000 });
                            if (sessionId) console.log(`[${sessionId}]`, `found selector: ${sel}`);
                            break;
                        } catch (e) {
                            if (sessionId) console.log(`[${sessionId}]`, `selector not found: ${sel}`);
                        }
                    }

                    const selectedContent = await page.evaluate((sels) => {
                        let foundContent = null;

                        // Try each selector until we find content
                        for (const sel of sels) {
                            try {
                                const element = document.querySelector(sel);
                                if (element) {
                                    foundContent = element.outerHTML;
                                    console.log(`Found content with selector: ${sel}`);
                                    break;
                                }
                            } catch (e) {
                                console.log(`Selector failed: ${sel} - ${e.message}`);
                            }
                        }

                        return foundContent;
                    }, selectors);

                    if (selectedContent) {
                        content = selectedContent;
                        if (sessionId) console.log(`[${sessionId}]`, `content extracted successfully with selector`);
                    } else {
                        if (sessionId) console.log(`[${sessionId}]`, `no content found with any selector: ${selectors.join(', ')}`);
                        content = await page.content();
                    }
                } catch (selectorError) {
                    console.error(`[${sessionId}]`, `selector error: ${selectorError.message}`);
                    content = await page.content();
                }
            } else {
                content = await page.content();
            }

            // Get page title and meta information
            const pageInfo = await page.evaluate(() => {
                return {
                    title: document.title,
                    url: window.location.href,
                    meta: Array.from(document.querySelectorAll('meta')).map(meta => ({
                        name: meta.name || meta.property,
                        content: meta.content
                    }))
                };
            });

            // Performance metrics
            const performanceMetrics = await page.metrics();
            const loadTime = Date.now() - startTime;

            await page.close();
            await browser.close();

            const result = {
                content,
                pageInfo,
                performance: {
                    loadTime,
                    metrics: performanceMetrics
                },
                statusCode: response.status(),
                headers: response.headers()
            };

            if (sessionId) console.log(`[${sessionId}]`, `NestJS rendering completed in ${loadTime}ms`);
            resolve(result);

        } catch (e) {
            console.error(`[${sessionId}]`, `NestJS rendering error: ${e.message}`);
            reject([500, `NestJS rendering error: ${e.message}`]);
        }
    });
}

// exports

exports.scrape = scrape;
exports.generatePDF = generatePDF;
exports.takeScreenshot = takeScreenshot;
exports.renderNestJS = renderNestJS;

// CLI

program.version(packageInfo.version);

program
    .command('fetch <url>')
    .description('fetches URL')
    .action(async function (url) {
        let req = {url};
        console.log(await scrape(req, null, true));
    });

program
    .command('scrape <url>')
    .description('scrapes URL')
    .option('-s, --selector <selector>', 'returns content after appearance of element pointed by css selector')
    .action(async function (url, cmd) {
        let req = {url};
        req.selector = cmd.selector;
        console.log(await scrape(req, null, false));
    });

program
    .command('pdf <url>')
    .description('generates PDF from URL')
    .option('-f, --format <format>', 'PDF format (A4, A3, Letter)', 'A4')
    .option('-o, --output <path>', 'output file path')
    .action(async function (url, cmd) {
        try {
            const options = { format: cmd.format };
            const pdf = await generatePDF({url, options}, null);

            if (cmd.output) {
                require('fs').writeFileSync(cmd.output, pdf);
                console.log(`PDF saved to: ${cmd.output}`);
            } else {
                process.stdout.write(pdf);
            }
        } catch (error) {
            console.error('PDF generation failed:', error);
            process.exit(1);
        }
    });

program
    .command('screenshot <url>')
    .description('takes screenshot of URL')
    .option('-w, --width <width>', 'viewport width', '1920')
    .option('-h, --height <height>', 'viewport height', '1080')
    .option('-o, --output <path>', 'output file path')
    .option('-f, --fullpage', 'take full page screenshot')
    .action(async function (url, cmd) {
        try {
            const options = {
                width: parseInt(cmd.width),
                height: parseInt(cmd.height),
                fullPage: cmd.fullpage || false
            };
            const screenshot = await takeScreenshot({url, options}, null);

            if (cmd.output) {
                require('fs').writeFileSync(cmd.output, screenshot);
                console.log(`Screenshot saved to: ${cmd.output}`);
            } else {
                process.stdout.write(screenshot);
            }
        } catch (error) {
            console.error('Screenshot failed:', error);
            process.exit(1);
        }
    });

program
    .command('render-nestjs <url>')
    .description('renders NestJS application with advanced options')
    .option('-w, --wait-for <selector>', 'wait for specific selector')
    .option('-t, --timeout <ms>', 'timeout in milliseconds', '30000')
    .option('--json', 'output as JSON')
    .action(async function (url, cmd) {
        try {
            const options = {
                waitForSelector: cmd.waitFor,
                timeout: parseInt(cmd.timeout)
            };
            const result = await renderNestJS({url, options}, null);

            if (cmd.json) {
                console.log(JSON.stringify(result, null, 2));
            } else {
                console.log(result.content);
            }
        } catch (error) {
            console.error('NestJS rendering failed:', error);
            process.exit(1);
        }
    });


// Only parse CLI arguments if this file is run directly
if (require.main === module) {
    program.parse(process.argv);
}


// direct call examples

// scrape({
//     url: 'http://example.com/',
//     selector: 'h1'
// }).then((content) => {
//     console.log(content);
// });

// securedScrape({
//     url: 'http://example.com/',
//     selector: 'h1',
//     hash: 'c020eed4c5703931fb45596bf32fd709'
// }).then((content) => {
//     console.log(content);
// });
