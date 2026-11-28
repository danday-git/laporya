export async function auditTextContrast(page) {
  return page.evaluate(() => {
    const rgb = (s) => (s.match(/[\d.]+/g) ?? []).map(Number);
    const composite = (fg, bg) => {
      const a = fg[3] ?? 1;
      return fg.slice(0, 3).map((v, i) => v * a + bg[i] * (1 - a));
    };
    const background = (el) => {
      const stack = [];
      for (let p = el; p; p = p.parentElement) stack.unshift(p);
      return stack.reduce(
        (bg, p) => composite(rgb(getComputedStyle(p).backgroundColor), bg),
        [255, 255, 255],
      );
    };
    const luminance = (color) =>
      color
        .map((v) => {
          const s = v / 255;
          return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        })
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    const failures = [];
    let checked = 0;
    for (const el of document.querySelectorAll('body *')) {
      if (
        ['SCRIPT', 'STYLE', 'OPTION'].includes(el.tagName) ||
        el.closest('.sr-only') ||
        !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
      )
        continue;
      if (!el.getBoundingClientRect().width || !el.getBoundingClientRect().height) continue;
      const input = ['INPUT', 'TEXTAREA'].includes(el.tagName);
      if (
        !input &&
        ![...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim())
      )
        continue;
      const text = input ? el.value || el.placeholder : el.textContent.trim();
      if (!text) continue;
      const style = getComputedStyle(el, input && !el.value ? '::placeholder' : null);
      const bg = background(el);
      const color = composite(
        rgb(el.tagName.toLowerCase() === 'text' ? style.fill : style.color),
        bg,
      );
      if (color.length !== 3) continue;
      const a = luminance(color),
        b = luminance(bg);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      const large =
        parseFloat(style.fontSize) >= 24 ||
        (parseFloat(style.fontSize) >= 18.66 && parseInt(style.fontWeight) >= 700);
      checked++;
      if (ratio + 0.01 < (large ? 3 : 4.5))
        failures.push({
          text: text.slice(0, 70),
          selector: el.className?.baseVal ?? el.className,
          ratio: Number(ratio.toFixed(2)),
        });
    }
    return { checked, failures };
  });
}
