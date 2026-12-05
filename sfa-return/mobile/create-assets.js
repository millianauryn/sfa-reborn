const fs = require('fs');
const { createCanvas } = require('canvas');

// Create assets directory if not exists
if (!fs.existsSync('assets')) {
  fs.mkdirSync('assets', { recursive: true });
}

// Create icon.png (1024x1024)
const iconCanvas = createCanvas(1024, 1024);
const iconCtx = iconCanvas.getContext('2d');
iconCtx.fillStyle = '#007AFF';
iconCtx.fillRect(0, 0, 1024, 1024);
iconCtx.fillStyle = '#fff';
iconCtx.font = 'bold 400px Arial';
iconCtx.textAlign = 'center';
iconCtx.textBaseline = 'middle';
iconCtx.fillText('SFA', 512, 512);
fs.writeFileSync('assets/icon.png', iconCanvas.toBuffer('image/png'));
console.log('Created assets/icon.png');

// Create splash.png (2732x2732 for iOS)
const splashCanvas = createCanvas(2732, 2732);
const splashCtx = splashCanvas.getContext('2d');
splashCtx.fillStyle = '#007AFF';
splashCtx.fillRect(0, 0, 2732, 2732);
splashCtx.fillStyle = '#fff';
splashCtx.font = 'bold 600px Arial';
splashCtx.textAlign = 'center';
splashCtx.textBaseline = 'middle';
splashCtx.fillText('SFA Mobile', 1366, 1366);
fs.writeFileSync('assets/splash.png', splashCanvas.toBuffer('image/png'));
console.log('Created assets/splash.png');

// Create adaptive-icon.png (1024x1024 for Android)
const adaptiveCanvas = createCanvas(1024, 1024);
const adaptiveCtx = adaptiveCanvas.getContext('2d');
adaptiveCtx.fillStyle = '#007AFF';
adaptiveCtx.beginPath();
adaptiveCtx.arc(512, 512, 400, 0, 2 * Math.PI);
adaptiveCtx.fill();
adaptiveCtx.fillStyle = '#fff';
adaptiveCtx.font = 'bold 300px Arial';
adaptiveCtx.textAlign = 'center';
adaptiveCtx.textBaseline = 'middle';
adaptiveCtx.fillText('SFA', 512, 520);
fs.writeFileSync('assets/adaptive-icon.png', adaptiveCanvas.toBuffer('image/png'));
console.log('Created assets/adaptive-icon.png');

// Create favicon.png (32x32)
const faviconCanvas = createCanvas(32, 32);
const faviconCtx = faviconCanvas.getContext('2d');
faviconCtx.fillStyle = '#007AFF';
faviconCtx.fillRect(0, 0, 32, 32);
faviconCtx.fillStyle = '#fff';
faviconCtx.font = 'bold 16px Arial';
faviconCtx.textAlign = 'center';
faviconCtx.textBaseline = 'middle';
faviconCtx.fillText('S', 16, 20);
fs.writeFileSync('assets/favicon.png', faviconCanvas.toBuffer('image/png'));
console.log('Created assets/favicon.png');

console.log('All assets created!');