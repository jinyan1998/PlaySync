const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const outdir = 'dist';

if (!fs.existsSync(outdir)) {
  fs.mkdirSync(outdir, { recursive: true });
}

// Build content script
esbuild.buildSync({
  entryPoints: ['content/content.ts'],
  bundle: true,
  outfile: path.join(outdir, 'content/content.js'),
  format: 'iife',
  platform: 'browser',
});

// Build popup
esbuild.buildSync({
  entryPoints: ['popup/popup.ts'],
  bundle: true,
  outfile: path.join(outdir, 'popup/popup.js'),
  format: 'iife',
  platform: 'browser',
});

// Build service worker
esbuild.buildSync({
  entryPoints: ['background/service-worker.ts'],
  bundle: true,
  outfile: path.join(outdir, 'background/service-worker.js'),
  format: 'iife',
  platform: 'browser',
});

// Copy manifest.json
fs.copyFileSync('manifest.json', path.join(outdir, 'manifest.json'));

// Copy popup.html
fs.copyFileSync('popup/popup.html', path.join(outdir, 'popup/popup.html'));

// Create placeholder icons if they don't exist
const iconsDir = 'icons';
if (!fs.existsSync(iconsDir)) {
  fs.mkdirSync(iconsDir, { recursive: true });
}

const sizes = [16, 48, 128];
sizes.forEach(size => {
  const iconPath = path.join(iconsDir, `icon${size}.png`);
  if (!fs.existsSync(iconPath)) {
    // Create a simple 1x1 transparent PNG as placeholder
    // In production, replace with actual icons
    const buf = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );
    fs.writeFileSync(iconPath, buf);
  }
});

// Copy icons to dist
sizes.forEach(size => {
  const src = path.join(iconsDir, `icon${size}.png`);
  const dst = path.join(outdir, 'icons', `icon${size}.png`);
  if (fs.existsSync(src)) {
    if (!fs.existsSync(path.dirname(dst))) {
      fs.mkdirSync(path.dirname(dst), { recursive: true });
    }
    fs.copyFileSync(src, dst);
  } else {
    // Create placeholder icons if they don't exist
    if (!fs.existsSync(path.dirname(dst))) {
      fs.mkdirSync(path.dirname(dst), { recursive: true });
    }
    const buf = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64'
    );
    fs.writeFileSync(dst, buf);
  }
});

console.log('Build complete. Output in', outdir);
