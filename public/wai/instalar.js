/* GESTLOK WAI · instalar como app (Android/PC con el aviso del navegador; iPhone con Compartir → Agregar a inicio). */
(()=>{
  if(document.documentElement.dataset.waiVisualPreview==='true'||document.documentElement.dataset.waiReadOnly==='true')return;
  const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
  if('serviceWorker' in navigator)navigator.serviceWorker.register('/wai/sw.js',{scope:'/wai/'}).catch(()=>{});
  if(standalone())return;
  let prompt=null;
  const box=document.createElement('aside');box.className='wai-install';box.hidden=true;box.setAttribute('aria-label','Instalar GESTLOK WAI');
  const text=document.createElement('span');
  const install=document.createElement('button');install.type='button';install.className='btn primary';install.textContent='Instalar app';
  const close=document.createElement('button');close.type='button';close.className='icon-btn';close.textContent='×';close.setAttribute('aria-label','Ocultar');
  box.append(text,install,close);document.body.append(box);
  const ios=/iphone|ipad|ipod/i.test(navigator.userAgent)&&!window.MSStream;
  const hidden=()=>{try{return localStorage.getItem('gestlok-wai-instalar-oculto')==='1';}catch{return false;}};
  // QA U1 (29/11): el aviso nunca tapa la caja de mensaje ni «Guardar». Mientras se ve, la app se achica
  // lo que mide el aviso (variable --wai-install-h) y se oculta solo al escribir (teclado abierto).
  const root=document.documentElement;
  const measure=()=>{const on=!box.hidden&&!typing;root.classList.toggle('wai-install-on',on);root.style.setProperty('--wai-install-h',on?Math.ceil(box.getBoundingClientRect().height)+'px':'0px');};
  let typing=false;
  const setHidden=v=>{box.hidden=v;measure();};
  if('ResizeObserver' in window)new ResizeObserver(measure).observe(box);
  addEventListener('resize',measure);
  document.addEventListener('focusin',e=>{if(e.target.closest?.('input,textarea,select,[contenteditable="true"]')&&!box.contains(e.target)){typing=true;box.classList.add('wai-install-typing');measure();}});
  document.addEventListener('focusout',()=>setTimeout(()=>{const a=document.activeElement;if(!a?.closest?.('input,textarea,select,[contenteditable="true"]')){typing=false;box.classList.remove('wai-install-typing');measure();}},150));
  const show=mode=>{if(hidden())return;text.textContent=mode==='ios'?'Instalá GESTLOK WAI: tocá Compartir y después «Agregar a inicio».':'Instalá GESTLOK WAI en este equipo para abrirla como una app.';install.hidden=mode==='ios';setHidden(false);};
  addEventListener('beforeinstallprompt',e=>{e.preventDefault();prompt=e;show('app');});
  addEventListener('appinstalled',()=>{setHidden(true);prompt=null;});
  install.onclick=async()=>{if(!prompt)return;prompt.prompt();try{await prompt.userChoice;}catch{}prompt=null;setHidden(true);};
  close.textContent='No mostrar más';close.className='wai-install-close';
  close.onclick=()=>{setHidden(true);try{localStorage.setItem('gestlok-wai-instalar-oculto','1');}catch{}};
  if(ios)show('ios');
})();
