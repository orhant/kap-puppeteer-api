/**
 * NextJS KAP Scraper Örneği
 * 30 sayfa KAP verisini çekip parse etme
 */

import PuppeteerClient from './puppeteer-client.js';
import * as cheerio from 'cheerio'; // HTML parse için

class KAPScraper {
    constructor() {
        this.client = new PuppeteerClient('http://localhost:8000');
        this.baseUrl = 'https://kap.org.tr/tr';
    }

    /**
     * KAP URL'lerini oluştur
     * @returns {Array} - KAP URL listesi
     */
    generateKAPUrls() {
        const urls = [
            // Ana şirket listesi
            `${this.baseUrl}/bist-sirketler`,
            
            // Sektör bazlı listeler
            `${this.baseUrl}/sirket-bilgileri/ozet/mali-tablolar`,
            `${this.baseUrl}/sirket-bilgileri/ozet/genel-bilgiler`,
            
            // Farklı kategoriler
            `${this.baseUrl}/bildirim-sorgu?period=1`,
            `${this.baseUrl}/bildirim-sorgu?period=3`,
            `${this.baseUrl}/bildirim-sorgu?period=6`,
            
            // Daha fazla URL ekleyebilirsiniz...
        ];

        // 30 sayfaya çıkarmak için parametreli URL'ler ekleyelim
        for (let i = 1; i <= 25; i++) {
            urls.push(`${this.baseUrl}/bist-sirketler?page=${i}`);
        }

        return urls.slice(0, 30); // İlk 30 URL
    }

    /**
     * HTML'i parse et ve şirket verilerini çıkar
     * @param {string} html - Ham HTML
     * @param {string} url - Kaynak URL
     * @returns {Array} - Parse edilmiş şirket verileri
     */
    parseCompanyData(html, url) {
        const $ = cheerio.load(html);
        const companies = [];

        // Finansal tablo satırlarını bul
        $('#financialTable tbody tr').each((index, element) => {
            const $row = $(element);
            
            // Başlık satırlarını atla
            if ($row.hasClass('text-white') || $row.find('td').length < 4) {
                return;
            }

            const cells = $row.find('td');
            if (cells.length >= 4) {
                const company = {
                    code: $(cells[0]).text().trim(),
                    name: $(cells[1]).text().trim(),
                    city: $(cells[2]).text().trim(),
                    auditor: $(cells[3]).text().trim(),
                    sourceUrl: url,
                    scrapedAt: new Date().toISOString()
                };

                // Boş olmayan kayıtları ekle
                if (company.code && company.name) {
                    companies.push(company);
                }
            }
        });

        return companies;
    }

    /**
     * Diğer sayfa tiplerini parse et
     * @param {string} html - Ham HTML
     * @param {string} url - Kaynak URL
     * @returns {Object} - Parse edilmiş veri
     */
    parseOtherData(html, url) {
        const $ = cheerio.load(html);
        
        // Genel veri çıkarma
        const data = {
            title: $('title').text().trim(),
            tables: [],
            links: [],
            sourceUrl: url,
            scrapedAt: new Date().toISOString()
        };

        // Tüm tabloları çıkar
        $('table').each((index, table) => {
            const $table = $(table);
            const tableData = {
                id: $table.attr('id') || `table_${index}`,
                class: $table.attr('class') || '',
                rows: []
            };

            $table.find('tr').each((rowIndex, row) => {
                const $row = $(row);
                const cells = [];
                
                $row.find('td, th').each((cellIndex, cell) => {
                    cells.push($(cell).text().trim());
                });
                
                if (cells.length > 0) {
                    tableData.rows.push(cells);
                }
            });

            if (tableData.rows.length > 0) {
                data.tables.push(tableData);
            }
        });

        // Önemli linkleri çıkar
        $('a[href*="sirket-bilgileri"]').each((index, link) => {
            const $link = $(link);
            data.links.push({
                text: $link.text().trim(),
                href: $link.attr('href'),
                fullUrl: new URL($link.attr('href'), url).href
            });
        });

        return data;
    }

    /**
     * Ana scraping fonksiyonu
     * @returns {Promise<Object>} - Scraping sonuçları
     */
    async scrapeAllPages() {
        console.log('🚀 KAP scraping başlatılıyor...');

        // API health check
        try {
            const health = await this.client.healthCheck();
            console.log('✅ Puppeteer API hazır:', health.status);
        } catch (error) {
            throw new Error(`Puppeteer API erişilemez: ${error.message}`);
        }

        // URL'leri oluştur
        const urls = this.generateKAPUrls();
        console.log(`📋 ${urls.length} sayfa işlenecek`);

        // Sayfaları çek
        const scrapingResult = await this.client.scrapeKAPPages(urls);

        // Sonuçları parse et
        const allCompanies = [];
        const allOtherData = [];
        const parseErrors = [];

        scrapingResult.results.forEach((result, index) => {
            if (!result.success) {
                return; // Hata olan sayfaları atla
            }

            try {
                const html = result.result.content;
                const url = result.page.url;

                if (url.includes('bist-sirketler')) {
                    // Şirket listesi sayfası
                    const companies = this.parseCompanyData(html, url);
                    allCompanies.push(...companies);
                    console.log(`📊 ${url}: ${companies.length} şirket bulundu`);
                } else {
                    // Diğer sayfa tipleri
                    const otherData = this.parseOtherData(html, url);
                    allOtherData.push(otherData);
                    console.log(`📄 ${url}: ${otherData.tables.length} tablo bulundu`);
                }
            } catch (parseError) {
                console.error(`Parse error for ${result.page.url}:`, parseError);
                parseErrors.push({
                    url: result.page.url,
                    error: parseError.message
                });
            }
        });

        return {
            companies: allCompanies,
            otherData: allOtherData,
            scrapingStats: {
                totalPages: urls.length,
                successfulPages: scrapingResult.successCount,
                failedPages: scrapingResult.errorCount,
                parseErrors: parseErrors.length
            },
            errors: {
                scrapingErrors: scrapingResult.errors,
                parseErrors
            }
        };
    }

    /**
     * Verileri veritabanına kaydet (örnek)
     * @param {Object} data - Scraping sonuçları
     */
    async saveToDatabase(data) {
        console.log('💾 Veritabanına kaydetme başlatılıyor...');

        // Burada kendi veritabanı kodunuzu yazın
        // Örnek: Prisma, TypeORM, MongoDB, vs.
        
        try {
            // Şirket verilerini kaydet
            for (const company of data.companies) {
                // await db.company.upsert({
                //     where: { code: company.code },
                //     update: company,
                //     create: company
                // });
                console.log(`💾 Şirket kaydedildi: ${company.code} - ${company.name}`);
            }

            // Diğer verileri kaydet
            for (const otherData of data.otherData) {
                // await db.scrapedData.create({
                //     data: otherData
                // });
                console.log(`💾 Veri kaydedildi: ${otherData.title}`);
            }

            console.log(`✅ Toplam ${data.companies.length} şirket ve ${data.otherData.length} veri kaydedildi`);
        } catch (error) {
            console.error('❌ Veritabanı kaydetme hatası:', error);
            throw error;
        }
    }
}

// NextJS API route örneği
export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    try {
        const scraper = new KAPScraper();
        const data = await scraper.scrapeAllPages();
        
        // Veritabanına kaydet
        await scraper.saveToDatabase(data);

        res.status(200).json({
            success: true,
            message: 'KAP scraping completed successfully',
            stats: data.scrapingStats,
            companiesFound: data.companies.length,
            otherDataFound: data.otherData.length
        });
    } catch (error) {
        console.error('Scraping error:', error);
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
}

// Standalone kullanım örneği
export { KAPScraper };
