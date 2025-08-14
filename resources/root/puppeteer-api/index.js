/**
 * Advanced REST API entry point with NestJS support, PDF generation, and screenshot capabilities.
 *
 * @author Lukasz Frankowski
 * @version 3.0.0
 */

const packageInfo = require('./package.json');

const { v4: uuidv4 } = require('uuid');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const Joi = require('joi');

const { scrape, generatePDF, takeScreenshot, renderNestJS } = require('./puppeteer');
const md5 = require('md5');
const fs = require('fs');

/**
 * Clean HTML content by removing scripts, styles, and unnecessary elements
 * @param {string} html - Raw HTML content
 * @param {boolean} withWrapper - Whether to add full HTML wrapper (default: true)
 * @returns {string} - Cleaned HTML content
 */
function cleanHTMLContent(html, withWrapper = true) {
    if (!html) return '';

    let cleanedHtml = html;

    // Remove script tags and their content
    cleanedHtml = cleanedHtml.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');

    // Remove style tags and their content
    cleanedHtml = cleanedHtml.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '');

    // Remove link tags (CSS files)
    cleanedHtml = cleanedHtml.replace(/<link\b[^>]*>/gi, '');

    // Remove inline style attributes
    cleanedHtml = cleanedHtml.replace(/\s*style\s*=\s*["'][^"']*["']/gi, '');

    // Remove data attributes (often used by JS frameworks)
    cleanedHtml = cleanedHtml.replace(/\s*data-[a-zA-Z0-9-]*\s*=\s*["'][^"']*["']/gi, '');

    // Remove event handlers
    cleanedHtml = cleanedHtml.replace(/\s*on[a-zA-Z]+\s*=\s*["'][^"']*["']/gi, '');

    // Remove class attributes (optional - comment out if you want to keep classes)
    // cleanedHtml = cleanedHtml.replace(/\s*class\s*=\s*["'][^"']*["']/gi, '');

    // Remove empty attributes
    cleanedHtml = cleanedHtml.replace(/\s*[a-zA-Z-]+\s*=\s*["']\s*["']/gi, '');

    // Clean up multiple spaces
    cleanedHtml = cleanedHtml.replace(/\s+/g, ' ');

    // If no wrapper requested, return just the cleaned content
    if (!withWrapper) {
        return cleanedHtml;
    }

    // Add basic styling for better readability
    const styledHtml = `
<!DOCTYPE html>
<html lang="tr">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Cleaned Content</title>
    <style>
        body {
            font-family: Arial, sans-serif;
            line-height: 1.6;
            max-width: 1200px;
            margin: 0 auto;
            padding: 20px;
            background-color: #f5f5f5;
        }
        .content {
            background: white;
            padding: 20px;
            border-radius: 8px;
            box-shadow: 0 2px 4px rgba(0,0,0,0.1);
        }
        h1, h2, h3, h4, h5, h6 {
            color: #333;
            margin-top: 1.5em;
        }
        p {
            margin-bottom: 1em;
        }
        table {
            width: 100%;
            border-collapse: collapse;
            margin: 1em 0;
        }
        th, td {
            border: 1px solid #ddd;
            padding: 8px;
            text-align: left;
        }
        th {
            background-color: #f2f2f2;
        }
        a {
            color: #007bff;
            text-decoration: none;
        }
        a:hover {
            text-decoration: underline;
        }
    </style>
</head>
<body>
    <div class="content">
        ${cleanedHtml}
    </div>
</body>
</html>`;

    return styledHtml;
}

var SALT;
if (process.env.SALT || process.env.SALT_FILE) {
    SALT = process.env.SALT || fs.readFileSync(process.env.SALT_FILE, 'utf8');
    console.log(`Using '${SALT}' as salt`);
} else {
    SALT = "NO-SALT";
    console.warn(`Warning: using default '${SALT}' salt, you should provide some randomly generated string as SALT environment variable`);
}
const PORT = 8000;

const app = express();

// Security and performance middleware
app.use(helmet());
app.use(cors());
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Rate limiting
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // limit each IP to 100 requests per windowMs
    message: 'Too many requests from this IP, please try again later.'
});
app.use(limiter);

/**
 * Does the same as `scrape()` but requires `url` to be signed
 *
 * @param {string} hash md5(`${url}:${SALT}`)
 * @param {string} url See `scrape()`
 * @param {string} selector See `scrape()`
 * @return {Promise<string>}
 */
async function securedScrape({url, selector, hash}, sessionId = "local", returnFullPage = false) {
    let myStr = `${url}:${SALT}`;
    let myHash = md5(myStr);

    if (hash !== myHash) {
        console.debug(`[${sessionId}]`, `invalid provided hash: ${hash}, while a proper one is: ${myHash} build from: "${myStr}"`);
        throw [401, 'invalid hash'];
    }

    return await scrape({url, selector}, sessionId, returnFullPage);
}

// Validation schemas
const scrapeSchema = Joi.object({
    url: Joi.string().uri().required(),
    selector: Joi.string().optional(),
    hash: Joi.string().required()
});

const pdfSchema = Joi.object({
    url: Joi.string().uri().required(),
    hash: Joi.string().required(),
    options: Joi.object({
        format: Joi.string().valid('A4', 'A3', 'Letter', 'Legal').default('A4'),
        printBackground: Joi.boolean().default(true),
        margin: Joi.object({
            top: Joi.string().default('1cm'),
            right: Joi.string().default('1cm'),
            bottom: Joi.string().default('1cm'),
            left: Joi.string().default('1cm')
        }).default({})
    }).default({})
});

const screenshotSchema = Joi.object({
    url: Joi.string().uri().required(),
    hash: Joi.string().required(),
    options: Joi.object({
        width: Joi.number().min(100).max(3840).default(1920),
        height: Joi.number().min(100).max(2160).default(1080),
        fullPage: Joi.boolean().default(true),
        type: Joi.string().valid('png', 'jpeg').default('png'),
        quality: Joi.number().min(0).max(100).when('type', {
            is: 'jpeg',
            then: Joi.number().default(80),
            otherwise: Joi.forbidden()
        })
    }).default({})
});

const nestjsSchema = Joi.object({
    url: Joi.string().uri().required(),
    hash: Joi.string().required(),
    options: Joi.object({
        waitForSelector: Joi.string().optional(),
        timeout: Joi.number().min(1000).max(60000).default(30000),
        waitUntil: Joi.string().valid('load', 'domcontentloaded', 'networkidle0', 'networkidle2').default('networkidle0'),
        executeScript: Joi.string().optional(),
        width: Joi.number().min(100).max(3840).default(1920),
        height: Joi.number().min(100).max(2160).default(1080)
    }).default({})
});

async function handleRequest(req, res, returnFullPage = false) {
    let sessionId = uuidv4().replace(/-.*/, '');
    console.log(`[${sessionId}]`, `requesting from: ${req.headers['x-forwarded-for'] || req.socket.remoteAddress} to fetch: ${req.body.url}`);

    if (!req.body.selector && !returnFullPage) {
        console.log(`[${sessionId}]`, `must provide a selector for scraping`);
        res.status(400).send('must provide a selector for scraping');
        return;
    }

    securedScrape(req.body, sessionId, returnFullPage).then((data) => {
        console.log(`[${sessionId}]`, `sending data with: ${data.length} bytes`);
        res.send(data);
    }).catch((data) => {
        console.log(`[${sessionId}]`, `sending error ${data[0]}: ${data[1]}`);
        res.status(data[0]).send(data[1]);
    })
}

// Original endpoints
app.post('/scrape', (req, res) => {
    handleRequest(req, res, false);
});

app.post('/fetch', (req, res) => {
    handleRequest(req, res, true);
});

// New PDF generation endpoint
app.post('/generate-pdf', async (req, res) => {
    const sessionId = uuidv4().replace(/-.*/, '');
    console.log(`[${sessionId}]`, `PDF request from: ${req.headers['x-forwarded-for'] || req.socket.remoteAddress} for: ${req.body.url}`);

    try {
        // Validate request
        const { error, value } = pdfSchema.validate(req.body);
        if (error) {
            console.log(`[${sessionId}]`, `validation error: ${error.details[0].message}`);
            return res.status(400).json({ error: error.details[0].message });
        }

        // Verify hash
        const myStr = `${value.url}:${SALT}`;
        const myHash = md5(myStr);
        if (value.hash !== myHash) {
            console.log(`[${sessionId}]`, `invalid hash for PDF generation`);
            return res.status(401).json({ error: 'invalid hash' });
        }

        const pdf = await generatePDF({ url: value.url, options: value.options }, sessionId);

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', 'attachment; filename="page.pdf"');
        res.send(pdf);

    } catch (error) {
        console.error(`[${sessionId}]`, `PDF generation error: ${error}`);
        const [status, message] = Array.isArray(error) ? error : [500, error.message];
        res.status(status).json({ error: message });
    }
});

// New screenshot endpoint
app.post('/screenshot', async (req, res) => {
    const sessionId = uuidv4().replace(/-.*/, '');
    console.log(`[${sessionId}]`, `Screenshot request from: ${req.headers['x-forwarded-for'] || req.socket.remoteAddress} for: ${req.body.url}`);

    try {
        // Validate request
        const { error, value } = screenshotSchema.validate(req.body);
        if (error) {
            console.log(`[${sessionId}]`, `validation error: ${error.details[0].message}`);
            return res.status(400).json({ error: error.details[0].message });
        }

        // Verify hash
        const myStr = `${value.url}:${SALT}`;
        const myHash = md5(myStr);
        if (value.hash !== myHash) {
            console.log(`[${sessionId}]`, `invalid hash for screenshot`);
            return res.status(401).json({ error: 'invalid hash' });
        }

        const screenshot = await takeScreenshot({ url: value.url, options: value.options }, sessionId);

        const contentType = value.options.type === 'jpeg' ? 'image/jpeg' : 'image/png';
        res.setHeader('Content-Type', contentType);
        res.send(screenshot);

    } catch (error) {
        console.error(`[${sessionId}]`, `Screenshot error: ${error}`);
        const [status, message] = Array.isArray(error) ? error : [500, error.message];
        res.status(status).json({ error: message });
    }
});

// New NestJS rendering endpoint
app.post('/render-nestjs', async (req, res) => {
    const sessionId = uuidv4().replace(/-.*/, '');
    console.log(`[${sessionId}]`, `NestJS render request from: ${req.headers['x-forwarded-for'] || req.socket.remoteAddress} for: ${req.body.url}`);

    try {
        // Validate request
        const { error, value } = nestjsSchema.validate(req.body);
        if (error) {
            console.log(`[${sessionId}]`, `validation error: ${error.details[0].message}`);
            return res.status(400).json({ error: error.details[0].message });
        }

        // Verify hash
        const myStr = `${value.url}:${SALT}`;
        const myHash = md5(myStr);
        if (value.hash !== myHash) {
            console.log(`[${sessionId}]`, `invalid hash for NestJS rendering`);
            return res.status(401).json({ error: 'invalid hash' });
        }

        const result = await renderNestJS({ url: value.url, options: value.options }, sessionId);
        res.json(result);

    } catch (error) {
        console.error(`[${sessionId}]`, `NestJS rendering error: ${error}`);
        const [status, message] = Array.isArray(error) ? error : [500, error.message];
        res.status(status).json({ error: message });
    }
});

// POST endpoint for render with advanced options
app.post('/render', async (req, res) => {
    const sessionId = uuidv4().replace(/-.*/, '');

    try {
        // Validate required fields
        if (!req.body.url) {
            return res.status(400).json({ error: 'URL is required' });
        }

        // Add protocol if missing
        const fullUrl = req.body.url.startsWith('http') ? req.body.url : `https://${req.body.url}`;

        // Extract options from request body
        const {
            selector,
            waitUntil = 'domcontentloaded', // Default to faster loading
            timeout = 15000, // Default to 15 seconds
            width = 1920,
            height = 1080,
            executeScript,
            waitForSelector,
            formData,
            headers,
            cookies,
            userAgent,
            cleanHtml = true
        } = req.body;

        console.log(`[${sessionId}]`, `POST render request for: ${fullUrl}${selector ? ` with selector: ${selector}` : ''}`);

        // Prepare options for renderNestJS
        const options = {
            selector,
            waitUntil,
            timeout,
            width,
            height,
            executeScript,
            waitForSelector,
            formData,
            headers,
            cookies,
            userAgent
        };

        // Use renderNestJS function
        const result = await renderNestJS({
            url: fullUrl,
            options
        }, sessionId);

        // Return response based on cleanHtml preference
        if (cleanHtml) {
            // Clean the content
            const cleanContent = cleanHTMLContent(result.content, !selector); // wrapper only if no selector
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.send(cleanContent);
        } else {
            // Return full result with metadata
            res.json({
                content: result.content,
                pageInfo: result.pageInfo,
                performance: result.performance,
                statusCode: result.statusCode,
                headers: result.headers
            });
        }

    } catch (error) {
        console.error(`[${sessionId}]`, `POST render error: ${error}`);
        const [status, message] = Array.isArray(error) ? error : [500, error.message];
        res.status(status).json({
            error: message,
            url: req.body.url,
            selector: req.body.selector
        });
    }
});

// POST endpoint for NextJS client applications
app.post('/render', async (req, res) => {
    const sessionId = uuidv4().replace(/-.*/, '');

    try {
        // Validate required fields
        if (!req.body.url) {
            return res.status(400).json({ error: 'URL is required' });
        }

        // Add protocol if missing
        const fullUrl = req.body.url.startsWith('http') ? req.body.url : `https://${req.body.url}`;

        // Extract options from request body
        const {
            selector,
            waitUntil = 'domcontentloaded', // Faster loading
            timeout = 15000, // 15 seconds default
            width = 1920,
            height = 1080,
            executeScript,
            waitForSelector,
            formData,
            headers,
            cookies,
            userAgent,
            returnMetadata = false
        } = req.body;

        console.log(`[${sessionId}]`, `POST render request for: ${fullUrl}${selector ? ` with selector: ${selector}` : ''}`);

        // Prepare options for renderNestJS
        const options = {
            selector,
            waitUntil,
            timeout,
            width,
            height,
            executeScript,
            waitForSelector,
            formData,
            headers,
            cookies,
            userAgent
        };

        // Use renderNestJS function
        const result = await renderNestJS({
            url: fullUrl,
            options
        }, sessionId);

        // Return response based on returnMetadata preference
        if (returnMetadata) {
            // Return full result with metadata for NextJS apps
            res.json({
                success: true,
                content: result.content,
                pageInfo: result.pageInfo,
                performance: result.performance,
                statusCode: result.statusCode,
                headers: result.headers,
                selector: selector || null,
                url: fullUrl
            });
        } else {
            // Return just the content as JSON (for NextJS client)
            const cleanContent = cleanHTMLContent(result.content, false); // No wrapper for API
            res.json({
                success: true,
                content: cleanContent,
                url: fullUrl,
                selector: selector || null,
                loadTime: result.performance?.loadTime || 0
            });
        }

    } catch (error) {
        console.error(`[${sessionId}]`, `POST render error: ${error}`);
        const [status, message] = Array.isArray(error) ? error : [500, error.message];
        res.status(status).json({
            success: false,
            error: message,
            url: req.body.url,
            selector: req.body.selector
        });
    }
});

// GET endpoint for easy browser access - Clean HTML rendering
app.get('/render/*', async (req, res) => {
    const sessionId = uuidv4().replace(/-.*/, '');

    try {
        // Extract URL from path
        const url = req.params[0];
        if (!url) {
            return res.status(400).send('URL is required. Usage: /render/https://example.com or /render/https://example.com?selector=.content');
        }

        // Add protocol if missing
        const fullUrl = url.startsWith('http') ? url : `https://${url}`;

        // Get selector from query parameter
        const selector = req.query.selector;

        console.log(`[${sessionId}]`, `GET render request for: ${fullUrl}${selector ? ` with selector: ${selector}` : ''}`);

        // Use renderNestJS function with clean HTML options
        const result = await renderNestJS({
            url: fullUrl,
            options: {
                selector: selector, // Pass selector in options
                waitUntil: 'networkidle0',
                timeout: 30000
            }
        }, sessionId);

        // If selector was used, return just the selected content without wrapper
        if (selector && result.content) {
            // Clean the selected content
            const cleanHtml = cleanHTMLContent(result.content, false); // false = no wrapper
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.send(cleanHtml);
        } else {
            // Clean full page HTML
            const cleanHtml = cleanHTMLContent(result.content, true); // true = with wrapper
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.send(cleanHtml);
        }

    } catch (error) {
        console.error(`[${sessionId}]`, `GET render error: ${error}`);
        const [status, message] = Array.isArray(error) ? error : [500, error.message];
        res.status(status).send(`
            <html>
                <head><title>Render Error</title></head>
                <body>
                    <h1>Render Error</h1>
                    <p>Error: ${message}</p>
                    <p>URL: ${req.params[0]}</p>
                    ${req.query.selector ? `<p>Selector: ${req.query.selector}</p>` : ''}
                </body>
            </html>
        `);
    }
});

// Health check and status endpoints
app.get('/health', (req, res) => {
    res.json({
        status: 'OK',
        version: packageInfo.version,
        timestamp: new Date().toISOString(),
        uptime: process.uptime()
    });
});

app.get('/status', (req, res) => {
    res.json({
        status: 'OK',
        version: packageInfo.version,
        features: ['scraping', 'pdf-generation', 'screenshots', 'nestjs-rendering', 'clean-html-rendering'],
        endpoints: ['/scrape', '/fetch', '/generate-pdf', '/screenshot', '/render-nestjs', '/render/*', '/health', '/status']
    });
});

app.listen(PORT, () => console.log(`Scraper API version ${packageInfo.version} is listening on port: ${PORT}`));

