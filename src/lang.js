// The game speaks Arabic (its first language) and English. Words live next to where they are used:
// L('عربي','English') in the code, and paired class="ar" / class="en" elements in the page.
let current='ar';
export const lang=()=>current;
export const L=(ar,en)=>current==='en'?en:ar;
export function setLang(code){
  current=code==='en'?'en':'ar';
  const page=document.documentElement;
  page.lang=current; page.dir=current==='en'?'ltr':'rtl';
  document.title=L('سباق','Sebaq');
}
