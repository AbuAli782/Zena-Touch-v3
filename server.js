const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PORT = 8000;
const CACHE = {};
const VIDEO_CACHE_SIZE = 50 * 1024 * 1024;
let currentCacheSize = 0;

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.svg': 'image/svg+xml',
    '.webp': 'image/webp',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.ogg': 'video/ogg',
    '.mov': 'video/quicktime',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
};

const COMPRESSIBLE = ['.html', '.css', '.js', '.json', '.svg'];

function preloadVideos() {
    const videoDir = path.join(__dirname, 'images');
    function walkDir(dir) {
        try {
            const files = fs.readdirSync(dir);
            files.forEach(file => {
                const filePath = path.join(dir, file);
                const stat = fs.statSync(filePath);
                if (stat.isDirectory()) {
                    walkDir(filePath);
                } else if (['.mp4', '.webm', '.ogg'].includes(path.extname(file).toLowerCase())) {
                    const relativePath = path.relative(__dirname, filePath);
                    if (currentCacheSize < VIDEO_CACHE_SIZE) {
                        try {
                            const data = fs.readFileSync(filePath);
                            CACHE[relativePath] = data;
                            currentCacheSize += data.length;
                            console.log( Cached: ${relativePath} (${(data.length / 1024 / 1024).toFixed(2)}MB));
                        } catch (e) {
                            console.error( Failed to cache: ${relativePath});
                        }
                    }
                }
            });
        } catch (e) {}
    }
    console.log(' Preloading videos...');
    walkDir(videoDir);
    console.log( Video cache ready (${(currentCacheSize / 1024 / 1024).toFixed(2)}MB));
}

function cacheSmallFiles() {
    const filesToCache = ['index.html', 'portfolio.html', 'decoration.html', 'electricity.html', 'plumbing.html', 'contact.html', 'styles.css', 'portfolio.css', 'service-detail.css', 'decoration.css', 'electricity.css', 'plumbing.css', 'portfolio.js', 'decoration.js', 'electricity.js', 'plumbing.js', 'video-handler.js'];
    console.log(' Caching static files...');
    filesToCache.forEach(file => {
        const filePath = path.join(__dirname, file);
        if (fs.existsSync(filePath)) {
            try {
                const data = fs.readFileSync(filePath);
                CACHE[file] = data;
                console.log( Cached: ${file});
            } catch (e) {
                console.error( Failed to cache: ${file});
            }
        }
    });
}

const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range');
    res.setHeader('Cache-Control', 'public, max-age=31536000');
    res.setHeader('ETag', "${Date.now()}");

    if (req.method === 'OPTIONS') {
        res.writeHead(200);
        res.end();
        return;
    }

    let filePath = path.join(__dirname, req.url === '/' ? 'index.html' : req.url);
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const relativePath = path.relative(__dirname, filePath);

    if (CACHE[relativePath]) {
        const data = CACHE[relativePath];
        if (COMPRESSIBLE.includes(ext) && req.headers['accept-encoding']?.includes('gzip')) {
            res.setHeader('Content-Encoding', 'gzip');
            res.setHeader('Content-Type', contentType);
            res.writeHead(200);
            zlib.gzip(data, (err, compressed) => {
                if (err) res.end(data);
                else res.end(compressed);
            });
            return;
        }
        res.setHeader('Content-Type', contentType);
        res.setHeader('Content-Length', data.length);
        res.writeHead(200);
        res.end(data);
        return;
    }

    fs.stat(filePath, (err, stats) => {
        if (err) {
            res.writeHead(404, { 'Content-Type': 'text/html' });
            res.end('<h1>404 - File Not Found</h1>', 'utf-8');
            return;
        }

        if (req.headers.range) {
            const fileSize = stats.size;
            const range = req.headers.range.replace(/bytes=/, '').split('-');
            const start = parseInt(range[0], 10);
            const end = range[1] ? parseInt(range[1], 10) : fileSize - 1;
            res.writeHead(206, {
                'Content-Type': contentType,
                'Content-Length': end - start + 1,
                'Content-Range': ytes ${start}-${end}/${fileSize}`
            });
            fs.createReadStream(filePath, { start, end }).pipe(res);
        } else {
            if (COMPRESSIBLE.includes(ext) && req.headers['accept-encoding']?.includes('gzip')) {
                res.setHeader('Content-Encoding', 'gzip');
                res.setHeader('Content-Type', contentType);
                res.writeHead(200);
                const stream = fs.createReadStream(filePath);
                stream.pipe(zlib.createGzip()).pipe(res);
            } else {
                res.setHeader('Content-Type', contentType);
                res.setHeader('Content-Length', stats.size);
                res.writeHead(200);
                fs.createReadStream(filePath).pipe(res);
            }
        }
    });
});

server.listen(PORT, () => {
    console.log('\n Server starting...\n');
    preloadVideos();
    cacheSmallFiles();
    console.log(\n Server running at http://localhost:${PORT}/\n);
    console.log(' Performance Features:');
    console.log('    Video caching in memory');
    console.log('    Gzip compression');
    console.log('    Range requests for streaming');
    console.log('    CORS enabled');
    console.log('    Browser caching\n');
});

process.on('SIGINT', () => {
    console.log('\n\n Server shutting down...\n');
    server.close();
    process.exit(0);
});
