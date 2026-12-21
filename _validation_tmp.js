const SUPABASE_URL="https://juchtytiqkrgqqwzuyld.supabase.co";
const SUPABASE_ANON_KEY="sb_publishable_-cMQtKo25FGi5Pp-coe38A_vBWuwHAH";
const EDITOR_EMAILS=["holaninabaldo@gmail.com","hello.sarasoldevila@gmail.com"];
let supabaseClient=null,currentUser=null,remoteReady=false,remoteChannel=null;
const KEY='lamerca_content_studio_v2';
let state=load(), currentFilter='all', editing=null, dragId=null;
function load(){
  try{
    let fresh=JSON.parse(localStorage.getItem(KEY));
    if(fresh)return normalize(fresh);
    let old=JSON.parse(localStorage.getItem('lamerca_content_studio_v1'));
    if(old){let migrated=normalize(old);localStorage.setItem(KEY,JSON.stringify(migrated));return migrated}
  }catch(e){}
  return normalize({notes:[],posts:[],feed:[]});
}
function normalize(s){
  s.notes=s.notes||[];s.posts=s.posts||[];
  s.projects=Array.isArray(s.projects)&&s.projects.length?s.projects:[{id:'saguir',name:'Saguir'}];
  if(!s.projects.some(p=>p.id==='saguir'))s.projects.unshift({id:'saguir',name:'Saguir'});
  s.activeProjectId=s.activeProjectId||'saguir';
  if(!s.projects.some(p=>p.id===s.activeProjectId))s.activeProjectId=s.projects[0].id;
  s.posts=s.posts.map(p=>({...p,projectId:p.projectId||'saguir',category:p.category||'Saguir Style',images:p.images|| (p.image?[p.image]:[]),publishDate:p.publishDate||'',publishTime:p.publishTime||'',archived:!!p.archived}));
  s.notes=s.notes.map(n=>({...n,projectId:n.projectId||'saguir',tag:n.tag||'Altres'}));
  s.feed=s.posts.filter(p=>!p.archived).map(p=>p.id);
  return s;
}
function activeProject(){return state.projects.find(p=>p.id===state.activeProjectId)||state.projects[0]}
function activePosts(){return state.posts.filter(p=>(p.projectId||'saguir')===state.activeProjectId)}
function activeNotes(){return state.notes.filter(n=>(n.projectId||'saguir')===state.activeProjectId)}
function renderProjectControls(){
 const select=document.getElementById('project-select');if(!select)return;
 select.innerHTML=state.projects.map(p=>`<option value="${esc(p.id)}" ${p.id===state.activeProjectId?'selected':''}>${esc(p.name)}</option>`).join('');
}
async function switchProject(id){
 if(!state.projects.some(p=>p.id===id)||id===state.activeProjectId)return;
 state.activeProjectId=id;
 renderProjectControls();render();await persistState();
 toast('Marca canviada: '+activeProject().name);
}
async function createProject(){
 const name=(prompt('Nom de la nova marca o compte:')||'').trim();
 if(!name)return;
 if(state.projects.some(p=>p.name.toLowerCase()===name.toLowerCase())){toast('Ja existeix una marca amb aquest nom.');return}
 const project={id:uid(),name};
 state.projects.push(project);state.activeProjectId=project.id;
 await persistState();renderProjectControls();render();
 showView('posts');toast('Marca creada: '+name);
}
const DB_NAME='sara_nina_studio_db', DB_STORE='workspace', DB_KEY='main';
function openStudioDB(){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB_NAME,1);
  req.onupgradeneeded=()=>{const db=req.result;if(!db.objectStoreNames.contains(DB_STORE))db.createObjectStore(DB_STORE)};
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error||new Error('No s’ha pogut obrir la base de dades'));
 });
}
async function saveLocalState(){
 state.feed=state.posts.filter(p=>!p.archived).map(p=>p.id);
 const db=await openStudioDB();
 await new Promise((resolve,reject)=>{
  const tx=db.transaction(DB_STORE,'readwrite');tx.objectStore(DB_STORE).put(state,DB_KEY);
  tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error||new Error('Error desant les dades'));tx.onabort=()=>reject(tx.error||new Error('S’ha cancel·lat el desament'));
 });
 db.close();
 try{localStorage.removeItem(KEY);localStorage.removeItem('lamerca_content_studio_v1')}catch(e){}
}
async function uploadEmbeddedImages(value,cache=new Map()){
 if(typeof value==='string'){
  if(!value.startsWith('data:image/'))return value;
  if(cache.has(value))return cache.get(value);
  const blob=await (await fetch(value)).blob();
  const ext=(blob.type.split('/')[1]||'jpg').replace('jpeg','jpg').replace(/[^a-z0-9]/gi,'');
  const path=`${currentUser.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
  const {error}=await supabaseClient.storage.from('studio-media').upload(path,blob,{contentType:blob.type,upsert:false});
  if(error)throw error;
  const {data}=supabaseClient.storage.from('studio-media').getPublicUrl(path);
  cache.set(value,data.publicUrl);return data.publicUrl;
 }
 if(Array.isArray(value))return Promise.all(value.map(v=>uploadEmbeddedImages(v,cache)));
 if(value&&typeof value==='object'){
  const out={};for(const [k,v] of Object.entries(value))out[k]=await uploadEmbeddedImages(v,cache);return out;
 }
 return value;
}
async function persistState(){
 await saveLocalState();
 if(!remoteReady||!supabaseClient||!currentUser)return;
 const cloudData=await uploadEmbeddedImages(state);
 // Replace local embedded image data with hosted URLs after successful upload.
 state=normalize(cloudData);await saveLocalState();
 const {error}=await supabaseClient.from('studio_workspace').upsert({id:'main',data:cloudData,updated_at:new Date().toISOString()},{onConflict:'id'});
 if(error)throw error;
 setCloudStatus('Desat al núvol');
}
async function restoreState(){
 try{
  const db=await openStudioDB();
  const saved=await new Promise((resolve,reject)=>{const tx=db.transaction(DB_STORE,'readonly'),req=tx.objectStore(DB_STORE).get(DB_KEY);req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error)});
  db.close();if(saved){state=normalize(saved);render()}else await saveLocalState();
 }catch(err){console.error('Error carregant l’espai de treball:',err);toast('No s’ha pogut obrir l’emmagatzematge del navegador.')}
}
function setCloudStatus(message){const el=document.getElementById('cloudstatus');if(el)el.textContent=message}
function showAuth(message=''){
 document.getElementById('app-shell').style.display='none';document.getElementById('authscreen').style.display='flex';
 document.getElementById('autherror').textContent=message;
}
async function signOut(){if(supabaseClient)await supabaseClient.auth.signOut();remoteReady=false;currentUser=null;if(remoteChannel)supabaseClient.removeChannel(remoteChannel);showAuth('Has tancat la sessió.')}
async function loadCloudWorkspace(){
 setCloudStatus('Sincronitzant…');
 const {data,error}=await supabaseClient.from('studio_workspace').select('data').eq('id','main').maybeSingle();
 if(error)throw error;
 if(data?.data){state=normalize(data.data);await saveLocalState();renderProjectControls();render()}
 else {state=normalize(state);await persistState()}
 renderProjectControls();
 remoteReady=true;setCloudStatus('Sincronitzat');
 if(remoteChannel)supabaseClient.removeChannel(remoteChannel);
 remoteChannel=supabaseClient.channel('studio-workspace-live').on('postgres_changes',{event:'UPDATE',schema:'public',table:'studio_workspace',filter:'id=eq.main'},async payload=>{
  if(!payload.new?.data)return;state=normalize(payload.new.data);await saveLocalState();render();setCloudStatus('Actualitzat per l’altra editora');
 }).subscribe();
}
async function onAuthenticated(user){
 const email=(user.email||'').toLowerCase();
 if(!EDITOR_EMAILS.includes(email)){await supabaseClient.auth.signOut();showAuth('Aquest correu no té permisos d’edició.');return}
 currentUser=user;document.getElementById('authscreen').style.display='none';document.getElementById('app-shell').style.display='block';document.getElementById('signed-email').textContent=email;
 try{await loadCloudWorkspace()}catch(err){console.error(err);remoteReady=false;setCloudStatus('Error de sincronització');toast('No s’ha pogut connectar amb el núvol: '+(err.message||'comprova Supabase'))}
}
async function initCloud(){
 await restoreState();
 if(!window.supabase?.createClient){showAuth('No s’ha pogut carregar el servei de connexió. Comprova la connexió a internet i torna-ho a provar.');return}
 supabaseClient=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
 const {data:{session}}=await supabaseClient.auth.getSession();
 if(session)await onAuthenticated(session.user);else showAuth();
 supabaseClient.auth.onAuthStateChange((_event,session)=>{if(session)onAuthenticated(session.user);else{remoteReady=false;currentUser=null;showAuth()}});
 document.getElementById('authform').addEventListener('submit',async e=>{
  e.preventDefault();const email=document.getElementById('auth-email').value.trim().toLowerCase(),password=document.getElementById('auth-password').value;
  if(!EDITOR_EMAILS.includes(email)){document.getElementById('autherror').textContent='Aquest correu no està autoritzat.';return}
  const {error}=await supabaseClient.auth.signInWithPassword({email,password});if(error)document.getElementById('autherror').textContent=error.message;
 });
 document.getElementById('signup-btn').addEventListener('click',async()=>{
  const email=document.getElementById('auth-email').value.trim().toLowerCase(),password=document.getElementById('auth-password').value;
  if(!EDITOR_EMAILS.includes(email)){document.getElementById('autherror').textContent='Aquest correu no està autoritzat.';return}
  if(password.length<6){document.getElementById('autherror').textContent='La contrasenya ha de tenir almenys 6 caràcters.';return}
  const {error}=await supabaseClient.auth.signUp({email,password,options:{emailRedirectTo:window.location.origin}});document.getElementById('autherror').textContent=error?error.message:'Compte creat. Revisa el correu i obre l’enllaç de confirmació. Tornaràs a aquesta aplicació.';
 });
}
function save(){
 state.feed=state.posts.filter(p=>!p.archived).map(p=>p.id);
 render();
 persistState().catch(err=>{console.error(err);toast('No s’han pogut desar els canvis. Comprova l’espai disponible del navegador.')});
}
function uid(){return 'x'+Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
function esc(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function toast(s){let t=document.getElementById('toast');t.textContent=s;t.style.display='block';setTimeout(()=>t.style.display='none',2300)}
function showView(v){document.querySelectorAll('main section').forEach(x=>x.classList.add('hidden'));document.getElementById('view-'+v).classList.remove('hidden');document.querySelectorAll('.nav button').forEach(b=>b.classList.toggle('active',b.dataset.view===v));if(v==='share')document.getElementById('clientpreview').classList.add('hidden')}
document.querySelectorAll('.nav button').forEach(b=>b.onclick=()=>showView(b.dataset.view));
function render(){renderProjectControls();renderPosts();renderFeed()}
function renderBoard(){let items=activeNotes().filter(n=>currentFilter==='all'||n.tag===currentFilter);document.getElementById('boardcount').textContent=items.length+' notes';let el=document.getElementById('board');el.innerHTML=items.map(n=>`<article class="note" draggable="true" data-id="${n.id}" onclick="openNote('${n.id}')"><div class="tag">${esc(n.tag||'Altres')} · ${esc(n.author||'Equip')}</div><h3>${esc(n.title||'Sense títol')}</h3><p>${esc(n.text||'')}</p>${n.image?`<img src="${n.image}" alt="">`:''}<div class="note-actions"><button class="textbtn" onclick="event.stopPropagation();convertNote('${n.id}')">Convertir en post ↗</button><button class="textbtn" onclick="event.stopPropagation();deleteNote('${n.id}')">Eliminar</button></div></article>`).join('')+`<button class="addtile" onclick="openNote()">＋ Afegir una idea</button>`;
el.querySelectorAll('.note').forEach(card=>{card.addEventListener('dragstart',()=>dragId=card.dataset.id);card.addEventListener('dragover',e=>e.preventDefault());card.addEventListener('drop',e=>{e.preventDefault();let target=card.dataset.id;let a=state.notes.findIndex(x=>x.id===dragId),b=state.notes.findIndex(x=>x.id===target);if(a>-1&&b>-1){let [it]=state.notes.splice(a,1);state.notes.splice(b,0,it);save()}})})}
function formatIcon(type){return type==='Reel'?'▶':type==='Carrusel'?'▧':'▣'}
function coverOf(p){return p.image||(p.images&&p.images[0])||''}
function dateParts(p){
 if(!p.publishDate)return {date:'—',day:'—'};
 const d=new Date(p.publishDate+'T12:00:00');
 const days=['Diumenge','Dilluns','Dimarts','Dimecres','Dijous','Divendres','Dissabte'];
 return {date:p.publishDate.split('-').reverse().join('/'),day:days[d.getDay()]};
}
function renderPosts(){
 const el=document.getElementById('posts');
 const rows=activePosts().map(p=>{
  const d=dateParts(p),cover=coverOf(p);
  return `<div class="postrow ${p.archived?'archived':''}" draggable="true" data-id="${p.id}" onclick="openPost('${p.id}')">
   <span class="muted">${d.date}</span><span class="muted">${d.day}</span><span class="muted">${esc(p.publishTime||'—')}</span>
   <span class="meta">${esc(p.type||'Post').toUpperCase()}</span>
   <span><span class="post-title">${esc(p.title||'Sense títol')}</span><br><span class="meta">${esc(p.category||'Saguir Style')}</span></span>
   ${cover?`<img class="thumb" src="${cover}">`:`<span class="no-thumb">—</span>`}
   <span class="post-caption">${esc(p.caption||p.notes||'Sense text')}</span>
   <span><span class="status-pill">${esc(p.status||'Idea')}${p.archived?' · Arxivada':''}</span></span>
   <button type="button" class="textbtn delete-row" title="Eliminar publicació" onclick="event.stopPropagation();deletePost('${p.id}')">Eliminar</button>
  </div>`;
 }).join('');
 el.innerHTML=rows||'<div class="emptyfeed" style="padding:30px">Encara no hi ha publicacions. Crea la primera amb «Nova publicació».</div>';
}
function renderFeed(){
 const el=document.getElementById('feed'),posts=activePosts().filter(p=>!p.archived);
 document.getElementById('feedcount').textContent=posts.length+' publicacions · '+activeProject().name;
 el.innerHTML=posts.length?posts.map(p=>`<div class="feeditem" draggable="true" data-id="${p.id}" onclick="openPost('${p.id}')">${coverOf(p)?`<img src="${coverOf(p)}">`:`<div class="empty">Sense imatge</div>`}<span class="formatmark" title="${esc(p.type)}">${formatIcon(p.type)} ${p.type==='Carrusel'?'Carrusel':p.type==='Reel'?'Reel':'Post'}</span><div class="overlay">${esc(p.title||'Sense títol')} · ${esc(p.status||'Idea')}</div></div>`).join(''):'<div class="emptyfeed">Encara no hi ha publicacions.</div>';
 let dragged=null;
 el.querySelectorAll('.feeditem').forEach(card=>{
  card.addEventListener('dragstart',e=>{dragged=card.dataset.id;dragId=dragged;card.classList.add('dragging');e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',dragged)});
  card.addEventListener('dragend',()=>{card.classList.remove('dragging');el.querySelectorAll('.feeditem').forEach(x=>x.classList.remove('dragover'))});
  card.addEventListener('dragover',e=>{e.preventDefault();e.dataTransfer.dropEffect='move';card.classList.add('dragover')});
  card.addEventListener('dragleave',()=>card.classList.remove('dragover'));
  card.addEventListener('drop',e=>{
   e.preventDefault();e.stopPropagation();card.classList.remove('dragover');
   const from=dragged||e.dataTransfer.getData('text/plain'),to=card.dataset.id;
   if(!from||from===to)return;
   const projectPosts=activePosts();
   const active=projectPosts.filter(x=>!x.archived);
   const fromIndex=active.findIndex(x=>x.id===from),toIndex=active.findIndex(x=>x.id===to);
   if(fromIndex<0||toIndex<0)return;
   const [moved]=active.splice(fromIndex,1);active.splice(toIndex,0,moved);
   const archived=projectPosts.filter(x=>x.archived);
   const reordered=[...active,...archived];
   const other=state.posts.filter(x=>(x.projectId||'saguir')!==state.activeProjectId);
   state.posts=[...other,...reordered];
   save();
  });
 });
}
function openModal(title,body){document.getElementById('modaltitle').textContent=title;document.getElementById('modalbody').innerHTML=body;document.getElementById('modalback').classList.add('show')}
function closeModal(){document.getElementById('modalback').classList.remove('show');editing=null;window.pendingGallery=undefined}
function openNote(id){let n=state.notes.find(x=>x.id===id)||{title:'',text:'',tag:'Looks',author:'Nina',image:'',projectId:state.activeProjectId};editing={kind:'note',id:id||null};openModal(id?'Editar nota':'Nova nota',`<form onsubmit="saveNote(event)"><div class="formgrid"><div class="field"><label>Títol de la idea</label><input name="title" value="${esc(n.title)}" placeholder="Ex. 3 looks per aquestes festes"></div><div class="field"><label>Categoria</label><input name="tag" value="${esc(n.tag||'')}" placeholder="Ex. Campanya, Idees, Producte"></div><div class="field full"><label>Notes i desenvolupament</label><textarea name="text" placeholder="Escriviu aquí totes les idees, referències, guió, observacions...">${esc(n.text)}</textarea></div><div class="field"><label>Autora</label><input name="author" value="${esc(n.author||'Nina')}"></div><div class="field"><label>Imatge de referència</label><input type="file" name="image" accept="image/*" onchange="previewFile(this,'noteimage')"></div><div class="field full">${n.image?`<img id="noteimage" class="preview" src="${n.image}">`:`<img id="noteimage" class="preview hidden">`}</div></div><div class="modalactions"><button type="button" class="btn light" onclick="closeModal()">Cancel·lar</button><button class="btn">Guardar nota</button></div></form>`)}
function saveNote(e){e.preventDefault();let f=e.target,old=state.notes.find(x=>x.id===editing.id),obj={id:editing.id||uid(),projectId:old?.projectId||state.activeProjectId,title:f.title.value,text:f.text.value,tag:f.tag.value,author:f.author.value,image:old?.image||''};let file=f.image.files[0];let done=()=>{if(old)Object.assign(old,obj);else state.notes.unshift(obj);save();closeModal();toast('Nota guardada')};if(file){let r=new FileReader();r.onload=()=>{obj.image=r.result;done()};r.readAsDataURL(file)}else done()}
function previewFile(input,id){let file=input.files[0];if(!file)return;let r=new FileReader();r.onload=()=>{let img=document.getElementById(id);img.src=r.result;img.classList.remove('hidden')};r.readAsDataURL(file)}
function deleteNote(id){if(confirm('Eliminar aquesta nota?')){state.notes=state.notes.filter(x=>x.id!==id);save();toast('Nota eliminada')}}
function convertNote(id){
 let n=state.notes.find(x=>x.id===id);if(!n)return;
 let p={id:uid(),projectId:n.projectId||state.activeProjectId,title:n.title,type:'Reel',category:n.tag||'Saguir Style',status:'Idea',caption:'',notes:n.text,hashtags:'',image:n.image||'',images:n.image?[n.image]:[],archived:false};
 state.posts.unshift(p);save();showView('posts');openPost(p.id);toast('Idea convertida en publicació');
}
function openPost(id){
 let p=state.posts.find(x=>x.id===id)||{title:'',type:'Reel',category:'',status:'Idea',caption:'',notes:'',hashtags:'',image:'',images:[],publishDate:'',publishTime:'',archived:false,projectId:state.activeProjectId};
 p.images=p.images|| (p.image?[p.image]:[]);
 editing={kind:'post',id:id||null};window.pendingGallery=[...p.images];
 let gallery=p.images.map((src,i)=>`<div class="galleryitem"><img src="${src}"><span class="coverflag">${i===0?'Portada':'Imatge '+(i+1)}</span><button type="button" class="btn light small" onclick="moveImage(${i},-1)" ${i===0?'disabled':''}>↑</button><button type="button" class="btn light small" onclick="moveImage(${i},1)" ${i===p.images.length-1?'disabled':''}>↓</button><button type="button" class="textbtn" onclick="removeImage(${i})">Eliminar</button></div>`).join('');
 openModal(id?'Editar publicació':'Nova idea / publicació',`<form onsubmit="return false">
 <div class="formgrid">
 <div class="field"><label>Títol</label><input name="title" value="${esc(p.title)}" placeholder="Ex. 3 looks per aquestes festes" required></div>
 <div class="field"><label>Format</label><select name="type">${['Reel','Post','Carrusel'].map(x=>`<option ${p.type===x?'selected':''}>${x}</option>`).join('')}</select></div>
 <div class="field"><label>Categoria temàtica</label><input name="category" value="${esc(p.category||'')}" placeholder="Ex. Campanya, Novetats, Editorial"></div>
 <div class="field"><label>Data de publicació</label><input type="date" name="publishDate" value="${esc(p.publishDate||'')}"></div><div class="field"><label>Hora de publicació</label><input type="time" name="publishTime" value="${esc(p.publishTime||'')}"></div>
 <div class="field"><label>Estat</label><select name="status">${['Idea','En preparació','En revisió','Aprovat','Publicat'].map(x=>`<option ${p.status===x?'selected':''}>${x}</option>`).join('')}</select></div>
 <div class="field full"><label>${p.type==='Carrusel'?'Imatges del carrusel (selecciona’n diverses)':'Imatge principal (pots afegir-ne més si cal)'}</label><input type="file" name="images" accept="image/*" multiple onchange="previewGallery(this)"><div class="hint">La primera imatge és la portada. Pots reordenar-les amb les fletxes després de pujar-les.</div></div>
 <div class="field full"><div id="postgallery" class="gallery">${gallery}</div></div>
 <div class="field full"><label>Copy de la publicació</label><textarea name="caption" placeholder="Text que acompanyarà la publicació...">${esc(p.caption)}</textarea></div>
 <div class="field full"><label>Notes internes / guió / instruccions</label><textarea name="notes" placeholder="Idees, pla de rodatge, material pendent, observacions...">${esc(p.notes)}</textarea></div>
 <div class="field full"><label>Hashtags</label><input name="hashtags" value="${esc(p.hashtags)}" placeholder="#lamerca #fashion"></div>
 <div class="field full"><label><input type="checkbox" name="archived" ${p.archived?'checked':''} style="width:auto"> Arxivar publicació (no apareixerà al Feed)</label></div>
 </div>
 <div class="modalactions"><button type="button" class="btn light" onclick="${id?`if(confirm('Eliminar publicació?'))deletePost('${p.id}')`:'closeModal()'}">${id?'Eliminar':'Cancel·lar'}</button><button type="button" class="btn" onclick="savePostClick(this)">Guardar publicació</button></div></form>`);
}
function previewGallery(input){
 let files=[...input.files];if(!files.length)return;
 let old=state.posts.find(x=>x.id===editing.id),base=old?.images|| (old?.image?[old.image]:[]);
 Promise.all(files.map(file=>new Promise(resolve=>{let r=new FileReader();r.onload=()=>resolve(r.result);r.readAsDataURL(file)}))).then(imgs=>{
  window.pendingGallery=base.concat(imgs);
  drawGallery();
 });
}
function drawGallery(){
 let el=document.getElementById('postgallery');if(!el)return;
 el.innerHTML=(window.pendingGallery||[]).map((src,i)=>`<div class="galleryitem"><img src="${src}"><span class="coverflag">${i===0?'Portada':'Imatge '+(i+1)}</span><button type="button" class="btn light small" onclick="moveImage(${i},-1)" ${i===0?'disabled':''}>↑</button><button type="button" class="btn light small" onclick="moveImage(${i},1)" ${i===(window.pendingGallery.length-1)?'disabled':''}>↓</button><button type="button" class="textbtn" onclick="removeImage(${i})">Eliminar</button></div>`).join('');
}
function moveImage(i,dir){let arr=window.pendingGallery||[];let j=i+dir;if(j<0||j>=arr.length)return;[arr[i],arr[j]]=[arr[j],arr[i]];window.pendingGallery=arr;drawGallery()}
function removeImage(i){window.pendingGallery=(window.pendingGallery||[]).filter((_,j)=>j!==i);drawGallery()}
async function savePostClick(button){
 const form=button.closest('form');
 if(!form){toast('No s’ha pogut llegir el formulari. Tanca’l i torna’l a obrir.');return;}
 const field=name=>form.querySelector(`[name="${name}"]`);
 const title=(field('title')?.value||'').trim();
 if(!title){toast('Escriu un títol abans de guardar.');field('title')?.focus();return;}
 button.disabled=true;button.textContent='Guardant…';
 try{
  const old=state.posts.find(x=>x.id===editing?.id);
  let imgs=[...(window.pendingGallery||old?.images|| (old?.image?[old.image]:[]))];
  const files=[...(field('images')?.files||[])];
  if(files.length){
   const read=file=>new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(reader.error||new Error('Error llegint la imatge'));
    reader.readAsDataURL(file);
   });
   const loaded=await Promise.all(files.map(read));
   // Do not duplicate files already shown in the gallery preview.
   if(window.pendingGallery && window.pendingGallery.length>=loaded.length) imgs=[...window.pendingGallery];
   else imgs=imgs.concat(loaded);
  }
  const obj={
   id:editing?.id||uid(),
   projectId:old?.projectId||state.activeProjectId,
   title,
   type:field('type')?.value||'Reel',
   category:field('category')?.value||'Saguir Style',
   status:field('status')?.value||'Idea',
   caption:field('caption')?.value||'',
   notes:field('notes')?.value||'',
   hashtags:field('hashtags')?.value||'',
   publishDate:field('publishDate')?.value||'',
   publishTime:field('publishTime')?.value||'',
   images:imgs,
   image:imgs[0]||'',
   archived:!!field('archived')?.checked
  };
  if(old) Object.assign(old,obj); else state.posts.unshift(obj);
  try{
   await persistState();
  }catch(storageError){
   if(old) Object.assign(old,{...old});
   else state.posts=state.posts.filter(p=>p.id!==obj.id);
   throw new Error('No s’ha pogut desar a la base de dades del navegador. Comprova que tinguis espai disponible.');
  }
  render();
  window.pendingGallery=undefined;
  closeModal();
  toast('Publicació guardada correctament');
 }catch(err){
  console.error('Error guardant publicació:',err);
  toast(err?.message||'No s’ha pogut guardar la publicació.');
  button.disabled=false;button.textContent='Guardar publicació';
 }
}

async function deletePost(id){
 const post=state.posts.find(x=>x.id===id);
 if(!post||!confirm(`Vols eliminar definitivament «${post.title||'aquesta publicació'}»?`))return;
 const previous=state.posts;
 state.posts=state.posts.filter(x=>x.id!==id);
 state.feed=state.posts.filter(p=>!p.archived).map(p=>p.id);
 try{
  await persistState();
  render();closeModal();toast('Publicació eliminada');
 }catch(err){
  state.posts=previous;render();toast('No s’ha pogut eliminar. Torna-ho a provar.');
 }
}
function newPostFromFeed(){showView('posts');openPost()}
function presentationHTML(){let posts=activePosts().filter(p=>!p.archived);let title=document.getElementById('sharetitle').value||('Proposta de contingut · '+activeProject().name);let intro=document.getElementById('shareintro').value||'';let cards=posts.map(p=>`<article><div class="img">${(p.images&&p.images.length?p.images:[p.image]).filter(Boolean).map(src=>`<img src="${src}">`).join('')||'<div class="noimg">Imatge pendent</div>'}</div><div class="type">${esc(p.type)} · ${esc(p.category||'Altres')} · ${esc(p.status)}</div><h2>${esc(p.title)}</h2>${p.caption?`<p>${esc(p.caption).replace(/\n/g,'<br>')}</p>`:''}${p.hashtags?`<small>${esc(p.hashtags)}</small>`:''}</article>`).join('');return `<!doctype html><html lang="ca"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>*{box-sizing:border-box}body{margin:0;background:#f7f6f2;color:#292923;font:14px/1.6 Arial,sans-serif}.wrap{max-width:1050px;margin:auto;padding:45px 24px}.brand{font:22px Georgia,serif;letter-spacing:.15em}.eyebrow{font-size:10px;letter-spacing:.2em;color:#888;text-transform:uppercase;margin-top:8px}.intro{max-width:620px;color:#666;margin:25px 0 40px}.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:22px}article{background:#fff;padding:0 0 18px}article .img{aspect-ratio:1;background:#e9e7df}article img{width:100%;height:100%;object-fit:cover} .noimg{height:100%;display:grid;place-items:center;color:#999}.type{font-size:9px;letter-spacing:.13em;color:#888;text-transform:uppercase;margin:14px 15px 6px}h2{font:22px Georgia,serif;font-weight:400;margin:0 15px 8px}p,small{display:block;margin:0 15px 8px;color:#666;font-size:12px}footer{margin-top:50px;padding-top:18px;border-top:1px solid #ddd;color:#999;font-size:10px;letter-spacing:.1em}@media(max-width:650px){.grid{grid-template-columns:repeat(2,1fr)}.wrap{padding:28px 15px}}@media(max-width:430px){.grid{grid-template-columns:1fr}}
.postlist-wrap{background:#fff;border:1px solid var(--line);border-radius:8px;overflow:auto}
.postlist-head,.postrow{display:grid;grid-template-columns:100px 100px 75px 85px minmax(180px,1.3fr) 76px minmax(220px,2fr) 105px 65px;gap:12px;align-items:center;min-width:900px}
.postlist-head{padding:12px 16px;background:#f7f6f2;color:#888;font-size:9px;letter-spacing:.13em}
.postrow{padding:11px 16px;border-top:1px solid var(--line);cursor:pointer;font-size:11px;min-height:78px}
.postrow:hover{background:#faf9f6}
.postrow .post-title{font-size:12px;font-weight:600;color:var(--ink)}
.postrow .post-caption{color:#777;line-height:1.45;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.postrow .thumb{width:58px;height:58px;object-fit:cover;border-radius:4px;background:#eeece6}
.postrow .no-thumb{width:58px;height:58px;display:grid;place-items:center;background:#eeece6;color:#aaa;border-radius:4px}
.postrow .muted{color:#888}
.postrow.archived{opacity:.5}
.postrow .status-pill{display:inline-block;background:#f0eee8;border-radius:20px;padding:5px 8px;font-size:9px;white-space:nowrap}
.postrow.dragging{opacity:.35}.delete-row{color:#9a554d;font-size:10px;padding:5px;border:0;background:transparent;cursor:pointer}
.feeditem.dragging{opacity:.35;outline:2px dashed #817761;outline-offset:-3px}
.feeditem.dragover{outline:2px solid #817761;outline-offset:-2px}
.feed-help{font-size:11px;color:#777;margin:0 0 12px}
@media(max-width:700px){.postlist-head,.postrow{grid-template-columns:80px 75px 60px 75px minmax(150px,1fr) 65px minmax(180px,1.5fr) 90px 60px;gap:8px;padding-left:10px;padding-right:10px}}
</style><div class="wrap"><div class="brand">SARA &amp; NINA STUDIO</div><div class="eyebrow">Content proposal</div><h1 style="font:38px Georgia,serif;font-weight:400;margin:35px 0 0">${esc(title)}</h1><div class="intro">${esc(intro).replace(/\n/g,'<br>')}</div><div class="grid">${cards||'<p>Encara no hi ha publicacions seleccionades.</p>'}</div><footer>SARA &amp; NINA STUDIO · PROPOSTA CREATIVA</footer></div></html>`}
function exportPresentation(){let blob=new Blob([presentationHTML()],{type:'text/html'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='proposta-'+activeProject().name.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'.html';a.click();URL.revokeObjectURL(url);toast('Presentació HTML generada')}
function previewPresentation(){let w=window.open();if(!w){toast('Permet les finestres emergents per previsualitzar');return}w.document.open();w.document.write(presentationHTML());w.document.close()}
render();
initCloud();