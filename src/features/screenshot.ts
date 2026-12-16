/** Adds a caption band to a viewer capture and downloads it as PNG. */
export async function downloadScreenshot(dataUrl: string, projectName: string, isDemo: boolean) {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  const band = Math.max(36, Math.round(img.height * 0.045));
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height + band;
  const g = c.getContext('2d')!;
  g.drawImage(img, 0, 0);
  g.fillStyle = '#1c1917';
  g.fillRect(0, img.height, c.width, band);
  g.font = `600 ${Math.round(band * 0.38)}px system-ui, sans-serif`;
  g.fillStyle = '#ffffff';
  g.textBaseline = 'middle';
  const y = img.height + band / 2;
  g.fillText(`${projectName}${isDemo ? '  ·  DEMO APARTMENT (not the client’s flat)' : ''}`, band * 0.4, y);
  g.font = `${Math.round(band * 0.32)}px system-ui, sans-serif`;
  g.fillStyle = '#d6d3d1';
  const right = `Preview only: colours, materials and lighting are indicative · ${new Date().toLocaleString()}`;
  g.textAlign = 'right';
  g.fillText(right, c.width - band * 0.4, y);
  const blob: Blob = await new Promise((res) => c.toBlob((b) => res(b!), 'image/png'));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${projectName.replace(/[^\w-]+/g, '_')}_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
