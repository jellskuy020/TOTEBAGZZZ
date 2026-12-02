const fs = require('node:fs');
const path = require('node:path');

const source = __dirname;
const output = path.join(source, 'dist');

if (!fs.existsSync(path.join(source, 'index.html')) || !fs.existsSync(path.join(source, 'assets'))) {
    throw new Error(`Static frontend not found: ${source}`);
}

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });
fs.copyFileSync(path.join(source, 'index.html'), path.join(output, 'index.html'));
fs.cpSync(path.join(source, 'assets'), path.join(output, 'assets'), { recursive: true });
fs.copyFileSync(
    path.join(source, 'node_modules', 'three', 'build', 'three.module.js'),
    path.join(output, 'assets', 'three.module.js')
);
