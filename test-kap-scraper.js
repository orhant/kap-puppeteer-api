/**
 * KAP Scraper Test Dosyası
 * Node.js ile test etmek için
 */

const PuppeteerClient = require('./puppeteer-client.js');

async function testSinglePage() {
    console.log('🧪 Tek sayfa testi başlatılıyor...');
    
    const client = new PuppeteerClient('http://localhost:8000');
    
    try {
        const result = await client.renderPage({
            url: 'https://kap.org.tr/tr/bist-sirketler',
            selector: '#financialTable',
            timeout: 10000
        });
        
        console.log('✅ Tek sayfa testi başarılı!');
        console.log('📄 İçerik uzunluğu:', result.content.length);
        console.log('⏱️ Yükleme süresi:', result.loadTime, 'ms');
        
        return result;
    } catch (error) {
        console.error('❌ Tek sayfa testi hatası:', error.message);
        throw error;
    }
}

async function testMultiplePages() {
    console.log('🧪 Çoklu sayfa testi başlatılıyor...');
    
    const client = new PuppeteerClient('http://localhost:8000');
    
    const testPages = [
        {
            url: 'https://kap.org.tr/tr/bist-sirketler',
            selector: '#financialTable'
        },
        {
            url: 'https://kap.org.tr/tr/sirket-bilgileri',
            selector: 'table'
        },
        {
            url: 'https://kap.org.tr/tr/bildirim-sorgu',
            selector: '.table-responsive'
        }
    ];
    
    try {
        const result = await client.renderMultiplePages(testPages, {
            concurrency: 2,
            timeout: 15000,
            onProgress: (progress) => {
                console.log(`📊 Progress: ${progress.completed}/${progress.total} - ${progress.current.url}`);
            }
        });
        
        console.log('✅ Çoklu sayfa testi başarılı!');
        console.log(`📈 Sonuçlar: ${result.successCount} başarılı, ${result.errorCount} hata`);
        
        return result;
    } catch (error) {
        console.error('❌ Çoklu sayfa testi hatası:', error.message);
        throw error;
    }
}

async function testKAPScraping() {
    console.log('🧪 KAP scraping testi başlatılıyor...');
    
    const client = new PuppeteerClient('http://localhost:8000');
    
    const kapUrls = [
        'https://kap.org.tr/tr/bist-sirketler',
        'https://kap.org.tr/tr/bist-sirketler?page=2',
        'https://kap.org.tr/tr/bist-sirketler?page=3'
    ];
    
    try {
        const result = await client.scrapeKAPPages(kapUrls);
        
        console.log('✅ KAP scraping testi başarılı!');
        console.log(`📊 Sonuçlar: ${result.successCount} başarılı, ${result.errorCount} hata`);
        
        // İlk başarılı sonucu göster
        const firstSuccess = result.results.find(r => r.success);
        if (firstSuccess) {
            console.log('📄 İlk sayfa içerik uzunluğu:', firstSuccess.result.content.length);
        }
        
        return result;
    } catch (error) {
        console.error('❌ KAP scraping testi hatası:', error.message);
        throw error;
    }
}

async function runAllTests() {
    console.log('🚀 Tüm testler başlatılıyor...\n');
    
    try {
        // Health check
        const client = new PuppeteerClient('http://localhost:8000');
        const health = await client.healthCheck();
        console.log('✅ API Health Check:', health.status, '\n');
        
        // Test 1: Tek sayfa
        await testSinglePage();
        console.log('');
        
        // Test 2: Çoklu sayfa
        await testMultiplePages();
        console.log('');
        
        // Test 3: KAP scraping
        await testKAPScraping();
        console.log('');
        
        console.log('🎉 Tüm testler başarıyla tamamlandı!');
        
    } catch (error) {
        console.error('💥 Test hatası:', error.message);
        process.exit(1);
    }
}

// Eğer doğrudan çalıştırılıyorsa testleri başlat
if (require.main === module) {
    runAllTests();
}

module.exports = {
    testSinglePage,
    testMultiplePages,
    testKAPScraping,
    runAllTests
};
