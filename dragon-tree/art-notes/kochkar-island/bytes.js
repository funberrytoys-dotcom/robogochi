// base64 -> bytes. A plain loop: Uint8Array.from(str, fn) calls fn once per byte and takes seconds on a phone.
export function b64bytes(s){const bin=atob(s),n=bin.length,u=new Uint8Array(n);for(let i=0;i<n;i++)u[i]=bin.charCodeAt(i);return u}
