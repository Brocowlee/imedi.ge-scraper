// ==========================================
// IMEDI ARTICLE SCRAPER & ARCHIVER
// ==========================================

(function() {
    'use strict';

    // --- CONFIGURATION ---
    const CONFIG = {
        selectors: {
            articleItem: 'a.single-item',
            title: '.title',
            date: '.date',
            // Selector for the actual content inside the article page
            articleContent: '.news-text',
            nextPage: 'a.pgng-navigation__next', 
        },
        // Delay between loading the list pages
        delayBetweenPages: 1000, 
        // Delay between fetching individual articles (to prevent blocking)
        delayBetweenArticles: 800, 
    };

    // --- STATE MANAGEMENT ---
    let state = {
        isRunning: false,
        articles: [], // Final collection
        scrapedUrls: new Set(),
        pageCount: 0
    };

    // --- UI CONTROLLER ---
    const UI = {
        panel: null,
        logContainer: null,
        btnStart: null,
        btnStop: null,
        btnDownload: null,

        init() {
            // Create Panel
            this.panel = document.createElement('div');
            Object.assign(this.panel.style, {
                position: 'fixed', top: '10px', right: '10px', width: '380px',
                backgroundColor: '#1a1a1a', color: '#00ff00', zIndex: '99999',
                padding: '15px', borderRadius: '8px', boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
                fontFamily: 'monospace', fontSize: '12px', opacity: '0.95'
            });

            // Header
            const header = document.createElement('h3');
            header.innerText = '🕷️ Imedi Scraper v2.0 (Deep)';
            header.style.marginTop = '0';
            header.style.borderBottom = '1px solid #333';
            header.style.paddingBottom = '10px';
            this.panel.appendChild(header);

            // Controls
            const controls = document.createElement('div');
            controls.style.marginBottom = '10px';
            controls.style.display = 'flex';
            controls.style.gap = '10px';

            this.btnStart = this.createButton('▶ Start', '#008000', () => Scraper.start());
            this.btnStop = this.createButton('⏹ Stop', '#cc0000', () => Scraper.stop());
            this.btnStop.disabled = true;
            this.btnDownload = this.createButton('⬇ Download JSON', '#0055aa', () => Scraper.download());
            this.btnDownload.disabled = true;

            controls.appendChild(this.btnStart);
            controls.appendChild(this.btnStop);
            controls.appendChild(this.btnDownload);
            this.panel.appendChild(controls);

            // Logs
            this.logContainer = document.createElement('div');
            Object.assign(this.logContainer.style, {
                height: '250px', overflowY: 'auto', backgroundColor: '#000',
                border: '1px solid #333', padding: '5px', marginTop: '10px',
                whiteSpace: 'pre-wrap'
            });
            this.panel.appendChild(this.logContainer);

            document.body.appendChild(this.panel);
            this.log('Ready. Click Start to scrape content.');
        },

        createButton(text, bgCol, action) {
            const btn = document.createElement('button');
            btn.innerText = text;
            Object.assign(btn.style, {
                backgroundColor: bgCol, color: 'white', border: 'none',
                padding: '8px 12px', borderRadius: '4px', cursor: 'pointer', flex: '1'
            });
            btn.onclick = action;
            return btn;
        },

        log(msg, type = 'info') {
            const line = document.createElement('div');
            const timestamp = new Date().toLocaleTimeString();
            line.innerText = `[${timestamp}] ${msg}`;
            line.style.color = type === 'error' ? '#ff5555' : (type === 'success' ? '#55ff55' : '#cccccc');
            this.logContainer.appendChild(line);
            this.logContainer.scrollTop = this.logContainer.scrollHeight;
        },

        setRunning(running) {
            this.btnStart.disabled = running;
            this.btnStop.disabled = !running;
            if(running) this.btnDownload.disabled = true;
        }
    };

    // --- HELPER FUNCTIONS ---
    const Utils = {
        parseDateToUnix(dateStr) {
            try {
                const cleanStr = dateStr.replace(/\s+/g, ' ').replace(/,/, '').trim(); 
                const dateObj = new Date(cleanStr);
                if (isNaN(dateObj.getTime())) throw new Error('Invalid Date');
                return Math.floor(dateObj.getTime() / 1000);
            } catch (e) {
                return null;
            }
        },

        wait(ms) {
            return new Promise(resolve => setTimeout(resolve, ms));
        },

        secureUrl(url) {
            if (window.location.protocol === 'https:' && url.startsWith('http:')) {
                return url.replace('http:', 'https:');
            }
            return url;
        }
    };

    // --- CORE LOGIC ---
    const Scraper = {
        async start() {
            state.isRunning = true;
            state.articles = [];
            state.pageCount = 0;
            state.scrapedUrls.clear();
            
            UI.setRunning(true);
            UI.log('Starting Deep Scraper...', 'success');

            let nextUrl = window.location.href;

            while (state.isRunning && nextUrl) {
                try {
                    UI.log(`\n--- Processing Page ${state.pageCount + 1} ---`);
                    
                    // 1. Get the Pagination Page
                    let doc = document;
                    if (state.pageCount > 0) {
                        nextUrl = Utils.secureUrl(nextUrl);
                        UI.log(`Fetching List: ${nextUrl}`);
                        const response = await fetch(nextUrl);
                        if (!response.ok) throw new Error(`HTTP ${response.status}`);
                        const text = await response.text();
                        doc = new DOMParser().parseFromString(text, 'text/html');
                    }

                    // 2. Identify Articles on this page
                    const pendingArticles = this.identifyArticles(doc);
                    
                    if (pendingArticles.length === 0) {
                        UI.log('No articles found on this list page. Stopping.', 'warn');
                        break;
                    }

                    UI.log(`Found ${pendingArticles.length} articles. Fetching content...`, 'info');

                    // 3. Deep Fetch: Get content for each identified article
                    for (let i = 0; i < pendingArticles.length; i++) {
                        if (!state.isRunning) break;

                        const item = pendingArticles[i];
                        try {
                            // Fetch the individual article page
                            const fullContent = await this.fetchArticleDetails(item.url);
                            item.content = fullContent;
                            
                            // Save to main state
                            state.articles.push(item);
                            
                            // Log progress (overwrite line if possible, or just log)
                            UI.log(`[${i+1}/${pendingArticles.length}] Scraped: ${item.title.substring(0, 20)}...`);
                            
                        } catch (e) {
                            UI.log(`[${i+1}/${pendingArticles.length}] Failed to load: ${item.url}`, 'error');
                            // Push it anyway with empty content so we don't lose the metadata
                            state.articles.push(item);
                        }

                        // Polite delay between article requests
                        await Utils.wait(CONFIG.delayBetweenArticles);
                    }

                    // 4. Find Next Page
                    state.pageCount++;
                    nextUrl = this.findNextPage(doc);
                    
                    if (!nextUrl) {
                        UI.log('End of pagination reached.', 'success');
                        break;
                    }

                    // Delay between pagination pages
                    await Utils.wait(CONFIG.delayBetweenPages);

                } catch (err) {
                    UI.log(`Error: ${err.message}`, 'error');
                    if(err.message === 'Failed to fetch') {
                         UI.log('Likely CORS/Mixed Content error. Stopping.', 'warn');
                    }
                    break;
                }
            }

            this.finish();
        },

        // Phase 1: Just get URL, Title, Date from the list
        identifyArticles(doc) {
            const items = doc.querySelectorAll(CONFIG.selectors.articleItem);
            const found = [];

            items.forEach(item => {
                const url = item.href;
                if (state.scrapedUrls.has(url)) return;

                const titleEl = item.querySelector(CONFIG.selectors.title);
                const dateEl = item.querySelector(CONFIG.selectors.date);

                const title = titleEl ? titleEl.innerText.trim() : 'No Title';
                const rawDate = dateEl ? dateEl.textContent.trim() : ''; 
                const dateUnix = Utils.parseDateToUnix(rawDate);

                found.push({
                    title: title,
                    content: "", // Will be filled later
                    url: url,
                    date: dateUnix
                });
                
                state.scrapedUrls.add(url);
            });

            return found;
        },

        // Phase 2: Fetch specific URL and parse .news-text
        async fetchArticleDetails(url) {
            url = Utils.secureUrl(url);
            const res = await fetch(url);
            const text = await res.text();
            const doc = new DOMParser().parseFromString(text, 'text/html');
            
            const contentEl = doc.querySelector(CONFIG.selectors.articleContent);
            if (!contentEl) return '';

            // Try to separate by paragraphs for cleaner text
            const paragraphs = Array.from(contentEl.querySelectorAll('p'));
            if (paragraphs.length > 0) {
                return paragraphs.map(p => p.innerText.trim()).join('\n\n');
            }

            return contentEl.innerText.trim();
        },

        findNextPage(doc) {
            const nextLink = doc.querySelector(CONFIG.selectors.nextPage);
            if (!nextLink) return null;
            
            const href = nextLink.getAttribute('href');
            if (!href || href.trim() === '#' || href.toLowerCase().startsWith('javascript:')) {
                return null;
            }
            if (nextLink.classList.contains('disabled')) return null;

            return nextLink.href;
        },

        stop() {
            UI.log('Stopping...', 'warn');
            state.isRunning = false;
        },

        finish() {
            state.isRunning = false;
            UI.setRunning(false);
            UI.btnDownload.disabled = false;
            UI.log(`Process Finished. Total collected: ${state.articles.length}`, 'success');
        },

        download() {
            if (state.articles.length === 0) {
                UI.log('Nothing to save.', 'error');
                return;
            }
            const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(state.articles, null, 2));
            const dl = document.createElement('a');
            dl.setAttribute("href", dataStr);
            dl.setAttribute("download", `imedi_articles_${Date.now()}.json`);
            document.body.appendChild(dl);
            dl.click();
            dl.remove();
            UI.log('JSON file downloaded.', 'success');
        }
    };

    UI.init();
})();