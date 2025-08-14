/**
 * NextJS Puppeteer API Client
 * KAP sitesinden veri çekmek için optimize edilmiş client
 */

class PuppeteerClient {
    constructor(baseUrl = 'http://localhost:8000') {
        this.baseUrl = baseUrl;
        this.defaultTimeout = 15000; // 15 saniye
    }

    /**
     * Tek bir sayfa render et
     * @param {Object} options - Render seçenekleri
     * @returns {Promise<Object>} - Render sonucu
     */
    async renderPage(options) {
        const {
            url,
            selector = null,
            timeout = this.defaultTimeout,
            returnMetadata = false,
            waitUntil = 'domcontentloaded',
            width = 1920,
            height = 1080
        } = options;

        try {
            const response = await fetch(`${this.baseUrl}/render`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    url,
                    selector,
                    timeout,
                    returnMetadata,
                    waitUntil,
                    width,
                    height
                })
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(`HTTP ${response.status}: ${errorData.error || 'Unknown error'}`);
            }

            const result = await response.json();
            
            if (!result.success) {
                throw new Error(result.error || 'Render failed');
            }

            return result;
        } catch (error) {
            console.error('Render error:', error);
            throw error;
        }
    }

    /**
     * Birden fazla sayfayı paralel olarak render et
     * @param {Array} pages - Sayfa listesi [{url, selector}, ...]
     * @param {Object} options - Genel seçenekler
     * @returns {Promise<Array>} - Render sonuçları
     */
    async renderMultiplePages(pages, options = {}) {
        const {
            concurrency = 3, // Aynı anda max 3 istek
            timeout = this.defaultTimeout,
            returnMetadata = false,
            onProgress = null // Progress callback
        } = options;

        const results = [];
        const errors = [];

        // Sayfaları gruplara böl (concurrency kadar)
        for (let i = 0; i < pages.length; i += concurrency) {
            const batch = pages.slice(i, i + concurrency);
            
            // Bu grubu paralel olarak işle
            const batchPromises = batch.map(async (page, index) => {
                try {
                    const result = await this.renderPage({
                        url: page.url,
                        selector: page.selector,
                        timeout,
                        returnMetadata,
                        ...page.options // Sayfa özel seçenekleri
                    });

                    // Progress callback
                    if (onProgress) {
                        onProgress({
                            completed: i + index + 1,
                            total: pages.length,
                            current: page,
                            result
                        });
                    }

                    return {
                        success: true,
                        page,
                        result,
                        index: i + index
                    };
                } catch (error) {
                    console.error(`Error rendering page ${page.url}:`, error);
                    
                    const errorResult = {
                        success: false,
                        page,
                        error: error.message,
                        index: i + index
                    };

                    errors.push(errorResult);
                    return errorResult;
                }
            });

            // Bu grubun tamamlanmasını bekle
            const batchResults = await Promise.all(batchPromises);
            results.push(...batchResults);

            // Kısa bir bekleme (rate limiting için)
            if (i + concurrency < pages.length) {
                await new Promise(resolve => setTimeout(resolve, 500));
            }
        }

        return {
            results,
            errors,
            successCount: results.filter(r => r.success).length,
            errorCount: errors.length,
            totalCount: pages.length
        };
    }

    /**
     * KAP sitesi için özel helper
     * @param {Array} urls - KAP URL'leri
     * @param {string} selector - CSS selector (default: #financialTable)
     * @returns {Promise<Array>} - KAP verileri
     */
    async scrapeKAPPages(urls, selector = '#financialTable') {
        const pages = urls.map(url => ({
            url,
            selector,
            options: {
                timeout: 10000, // KAP için 10 saniye yeterli
                waitUntil: 'domcontentloaded'
            }
        }));

        console.log(`🚀 KAP scraping başlatılıyor: ${urls.length} sayfa`);

        const result = await this.renderMultiplePages(pages, {
            concurrency: 2, // KAP için daha konservatif
            onProgress: (progress) => {
                console.log(`📄 Progress: ${progress.completed}/${progress.total} - ${progress.current.url}`);
            }
        });

        console.log(`✅ KAP scraping tamamlandı: ${result.successCount} başarılı, ${result.errorCount} hata`);

        return result;
    }

    /**
     * Health check
     * @returns {Promise<Object>} - API durumu
     */
    async healthCheck() {
        try {
            const response = await fetch(`${this.baseUrl}/health`);
            return await response.json();
        } catch (error) {
            throw new Error(`Health check failed: ${error.message}`);
        }
    }

    /**
     * API status
     * @returns {Promise<Object>} - API özellikleri
     */
    async getStatus() {
        try {
            const response = await fetch(`${this.baseUrl}/status`);
            return await response.json();
        } catch (error) {
            throw new Error(`Status check failed: ${error.message}`);
        }
    }
}

// Export for NextJS
export default PuppeteerClient;

// CommonJS export (Node.js)
if (typeof module !== 'undefined' && module.exports) {
    module.exports = PuppeteerClient;
}
