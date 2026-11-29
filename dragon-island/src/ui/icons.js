// Chunky kid-friendly icons (64x64, dark warm outline).
const O='#3d2a24';
const svg=(body)=>`<svg viewBox="0 0 64 64" aria-hidden="true" stroke="${O}" stroke-width="4" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;
export const ICONS={
  feed:svg(`<path d="M32 14c4-6 12-8 16-6-2 5-8 9-16 8z" fill="#6fcf5f"/><path d="M32 16v8" fill="none"/>
    <circle cx="22" cy="34" r="10" fill="#ff5b7f"/><circle cx="42" cy="34" r="10" fill="#ff5b7f"/><circle cx="32" cy="48" r="10" fill="#e8355d"/>
    <circle cx="19" cy="31" r="2.5" fill="#fff" stroke="none"/><circle cx="39" cy="31" r="2.5" fill="#fff" stroke="none"/><circle cx="29" cy="45" r="2.5" fill="#fff" stroke="none"/>`),
  pet:svg(`<path d="M18 36V20a4 4 0 0 1 8 0v12V14a4 4 0 0 1 8 0v18V16a4 4 0 0 1 8 0v18-8a4 4 0 0 1 8 0v14c0 10-7 18-17 18h-2c-7 0-11-4-15-10l-7-10a4 4 0 0 1 6-5z" fill="#ffe1c4"/>
    <path d="M40 8c2-3 7-2 7 2 0 3-4 6-7 8-3-2-7-5-7-8 0-4 5-5 7-2z" fill="#ff5b7f" stroke-width="3"/>`),
  play:svg(`<circle cx="32" cy="34" r="20" fill="#fff"/><path d="M14 28c8 4 28 4 36 0M16 42c8-4 24-4 32 0" fill="none" stroke="#ff5b7f" stroke-width="5"/>
    <path d="M32 14c-6 6-6 34 0 40" fill="none" stroke="#5aa8ff" stroke-width="5"/><circle cx="32" cy="34" r="20" fill="none"/>`),
  sleep:svg(`<path d="M40 10a22 22 0 1 0 14 34A18 18 0 0 1 40 10z" fill="#ffe27a"/>
    <path d="M48 12l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#fff" stroke-width="2.5"/>`),
  wake:svg(`<circle cx="32" cy="32" r="11" fill="#ffd23e"/><g stroke-width="4">${[0,45,90,135,180,225,270,315].map(a=>{const r=a*Math.PI/180;return `<path d="M${32+Math.cos(r)*17} ${32+Math.sin(r)*17}L${32+Math.cos(r)*24} ${32+Math.sin(r)*24}"/>`}).join('')}</g>`),
  gem:svg(`<path d="M20 12h24l10 14-22 28L10 26z" fill="#5fe0b5"/><path d="M10 26h44M20 12l6 14 6 28 6-28 6-14M26 26l6-14 6 14" fill="none" stroke-width="3"/>
    <path d="M24 16l-6 8" stroke="#fff" stroke-width="3"/>`),
  soundOn:svg(`<path d="M12 26h10l12-10v32L22 38H12z" fill="#ffd23e"/><path d="M42 24c4 4 4 12 0 16M48 18c8 8 8 20 0 28" fill="none"/>`),
  soundOff:svg(`<path d="M12 26h10l12-10v32L22 38H12z" fill="#ddd"/><path d="M42 26l12 12M54 26L42 38" fill="none"/>`),
  heart:svg(`<path d="M32 54C14 42 8 32 12 22c3-8 14-10 20-2 6-8 17-6 20 2 4 10-2 20-20 32z" fill="#ff5b7f"/>`),
  egg:svg(`<path d="M32 8c11 0 20 18 20 30a20 20 0 0 1-40 0C12 26 21 8 32 8z" fill="#f4d9a8"/><circle cx="26" cy="30" r="3.5" fill="#c78a5a" stroke="none"/><circle cx="38" cy="40" r="4" fill="#c78a5a" stroke="none"/><circle cx="30" cy="46" r="2.5" fill="#c78a5a" stroke="none"/>`),
  gear:svg(`<circle cx="32" cy="32" r="9" fill="#fff"/><path d="M32 8v8M32 48v8M8 32h8M48 32h8M15 15l6 6M43 43l6 6M15 49l6-6M43 21l6-6" fill="none" stroke-width="6"/>`)
};
export const gemDataUrl='data:image/svg+xml,'+encodeURIComponent(ICONS.gem.replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" '));
