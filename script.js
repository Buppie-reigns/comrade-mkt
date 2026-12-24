// Shared light/dark/system theme preference. Stored locally on this device.
(function initComradeTheme(){
  const key='comrade-mkt-theme';
  const valid=['light','dark','system'];
  let preference=localStorage.getItem(key);
  if(!valid.includes(preference))preference='system';
  const media=window.matchMedia('(prefers-color-scheme: dark)');
  function apply(){
    const resolved=preference==='system'?(media.matches?'dark':'light'):preference;
    document.documentElement.dataset.theme=resolved;
    document.body.dataset.theme=resolved;
    const button=document.getElementById('themeToggle');
    if(button){
      const icon=button.querySelector('.theme-toggle-icon');
      const label=button.querySelector('.theme-toggle-label');
      if(icon)icon.textContent=preference==='system'?'◐':preference==='dark'?'☀':'☾';
      if(label)label.textContent=preference==='system'?'System':preference==='dark'?'Dark':'Light';
      button.setAttribute('aria-label','Colour theme: '+preference+'. Activate to change theme.');
      button.title='Colour theme: '+preference+' (click to change)';
    }
  }
  document.addEventListener('DOMContentLoaded',()=>{
    apply();
    const button=document.getElementById('themeToggle');
    if(button)button.addEventListener('click',()=>{
      preference=preference==='system'?'light':preference==='light'?'dark':'system';
      localStorage.setItem(key,preference);apply();
    });
  });
  media.addEventListener?.('change',()=>{if(preference==='system')apply();});
  apply();
})();

// COMRADE MKT — Supabase-connected frontend.
// The publishable key is designed for browser use. Never put a service_role/secret key here.
const SUPABASE_URL = 'https://kmkfexumqgutclcsqlja.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_9-v-BWV98TFsUxXT7zSVPg_NoxTGTjL';

const { createClient } = window.supabase;
const db = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
let currentUser = null;
let pendingChatProductId = null;
let activeChatConversation = null;
let activeChatChannel = null;
let inboxChatChannel = null;
let chatConversations = [];
let activeCategory = 'All';
let authMode = 'login';
let profileMap = new Map();
const grid = document.getElementById('productGrid');
const searchInput = document.getElementById('searchInput');
const conditionFilter = document.getElementById('conditionFilter');
const sellDialog = document.getElementById('sellDialog');
const authDialog = document.getElementById('authDialog');
const profileDialog = document.getElementById('profileDialog');
let currentProfile = null;
let selectedAvatarFile = null;
const money = value => 'KES ' + Number(value).toLocaleString('en-KE');
const categoryEmoji = { Electronics:'📱', Books:'📚', Fashion:'👕', Furniture:'🪑', Other:'📦' };

function setStatus(message) { document.getElementById('marketStatus').textContent = message; }
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function normalizePhone(value) { return String(value).replace(/[^\d+]/g, '').replace(/^0/, '254'); }
function openAuth(mode='login') {
  authMode = mode; updateAuthForm();
  if (!authDialog.open) authDialog.showModal();
}
function updateAuthForm() {
  const register = authMode === 'register';
  document.getElementById('authTitle').textContent = register ? 'Create your account' : 'Log in';
  document.getElementById('authIntro').textContent = register ? 'Register with your email to start using the marketplace.' : 'Log in to publish and manage your listings.';
  document.getElementById('nameField').classList.toggle('hidden', !register);
  document.getElementById('registerProfileFields').classList.toggle('hidden', !register);
  document.querySelector('#authForm [name="display_name"]').required = register;
  document.getElementById('authSubmit').textContent = register ? 'Create account' : 'Log in';
  document.getElementById('authSwitch').textContent = register ? 'Already have an account? Log in' : 'Create an account instead';
  document.getElementById('authMessage').textContent = '';
}
function renderListings(items) {
  const query = searchInput.value.trim().toLowerCase();
  const condition = conditionFilter.value;
  const shown = items.filter(item => {
    const itemCondition = item.condition === 'second_hand' ? 'Second-hand' : 'New';
    return !profileMap.get(item.seller_id)?.is_suspended &&
      (activeCategory === 'All' || item.category === activeCategory) &&
      (condition === 'All' || itemCondition === condition) &&
      `${item.title} ${item.category} ${item.description || ''}`.toLowerCase().includes(query);
  });
  grid.innerHTML = shown.map(item => {
    const itemCondition = item.condition === 'second_hand' ? 'Second-hand' : 'New';
    const sellerProfile = profileMap.get(item.seller_id);
    const seller = item.seller_id === currentUser?.id ? 'You' : (sellerProfile?.display_name || 'COMRADE MKT member');
    const initials = item.seller_id === currentUser?.id ? 'YOU' : (seller.split(/\s+/).map(part => part[0]).slice(0,2).join('').toUpperCase() || 'CM');
    const contact = item.seller_id !== currentUser?.id ? `<button type="button" class="contact-link message-seller-button" data-product-id="${escapeHtml(item.id)}">Message seller</button>` : '<span class="contact-link">Your listing</span>';
    const photo = Array.isArray(item.image_urls) && item.image_urls.length ? item.image_urls[0] : null;
    const visual = photo ? '<img class="product-photo" src="' + escapeHtml(photo) + '" alt="' + escapeHtml(item.title) + '" loading="lazy"><span class="condition-pill">' + itemCondition + '</span>' + (item.image_urls.length > 1 ? '<span class="photo-count">＋' + (item.image_urls.length - 1) + '</span>' : '') : '<span>' + (categoryEmoji[item.category] || '📦') + '</span><span class="condition-pill">' + itemCondition + '</span>';
    return `<article class="product-card" data-product-id="${escapeHtml(item.id)}" tabindex="0" role="button" aria-label="View details for ${escapeHtml(item.title)}"><div class="product-visual ${String(item.category).toLowerCase()}">${visual}</div><div class="product-info"><span class="product-category">${escapeHtml(item.category)}</span><h3>${escapeHtml(item.title)}</h3><div class="product-price">${money(item.price)}</div><p class="product-description">${escapeHtml(item.description || 'Message the seller for more details.')}</p><div class="seller-row"><button type="button" class="seller-name seller-open" data-seller-id="${escapeHtml(item.seller_id)}"><span class="seller-avatar">${escapeHtml(initials)}</span>${escapeHtml(seller)}</button>${contact}</div></div></article>`;
  }).join('');
  document.getElementById('listingCount').textContent = `${shown.length} ${shown.length === 1 ? 'listing' : 'listings'}`;
  document.getElementById('emptyState').classList.toggle('hidden', shown.length !== 0);
  grid.classList.toggle('hidden', shown.length === 0);
}

const productDialog = document.getElementById('productDialog');
let activeProduct = null;
let activePhotoIndex = 0;

function showProductPhoto(index) {
  if (!activeProduct) return;
  const photos = Array.isArray(activeProduct.image_urls) ? activeProduct.image_urls : [];
  if (!photos.length) {
    document.getElementById('galleryMainImage').classList.add('hidden');
    document.getElementById('galleryNoPhoto').classList.remove('hidden');
    document.getElementById('galleryPosition').textContent = '';
    document.getElementById('galleryThumbnails').innerHTML = '';
    document.getElementById('galleryPrev').classList.add('hidden');
    document.getElementById('galleryNext').classList.add('hidden');
    return;
  }
  activePhotoIndex = (index + photos.length) % photos.length;
  const mainImage = document.getElementById('galleryMainImage');
  mainImage.src = photos[activePhotoIndex];
  mainImage.alt = activeProduct.title + ' photo ' + (activePhotoIndex + 1);
  mainImage.classList.remove('hidden');
  document.getElementById('galleryNoPhoto').classList.add('hidden');
  document.getElementById('galleryPosition').textContent = (activePhotoIndex + 1) + ' / ' + photos.length;
  document.getElementById('galleryPrev').classList.toggle('hidden', photos.length < 2);
  document.getElementById('galleryNext').classList.toggle('hidden', photos.length < 2);
  document.getElementById('galleryThumbnails').innerHTML = photos.map((url, i) =>
    '<button type="button" class="gallery-thumb ' + (i === activePhotoIndex ? 'active' : '') + '" data-photo-index="' + i + '" aria-label="View photo ' + (i + 1) + '">' +
    '<img src="' + escapeHtml(url) + '" alt="" loading="lazy"></button>'
  ).join('');
}

function openProductDetails(productId) {
  activeProduct = allListings.find(item => String(item.id) === String(productId));
  if (!activeProduct) return;
  const photos = Array.isArray(activeProduct.image_urls) ? activeProduct.image_urls : [];
  document.getElementById('detailCategory').textContent = activeProduct.category || 'Other';
  document.getElementById('detailTitle').textContent = activeProduct.title || 'Untitled item';
  document.getElementById('detailPrice').textContent = money(activeProduct.price);
  document.getElementById('detailCondition').textContent = activeProduct.condition === 'second_hand' ? 'Second-hand' : 'New';
  document.getElementById('detailDescription').textContent = activeProduct.description || 'No description provided.';
  const detailSellerLink = document.getElementById('detailSellerLink');
  detailSellerLink.textContent = (profileMap.get(activeProduct.seller_id)?.display_name || 'View seller storefront') + ' ↗';
  detailSellerLink.dataset.sellerId = activeProduct.seller_id;
  const messageButton = document.getElementById('messageSellerButton');
  messageButton.classList.toggle('hidden', currentUser?.id === activeProduct.seller_id);
  messageButton.disabled = false;
  const recordButton=document.getElementById('recordTransactionButton');
  recordButton.classList.toggle('hidden',!currentUser||currentUser.id===activeProduct.seller_id);
  document.getElementById('transactionMessage').textContent='A review becomes available after both parties confirm the transaction.';
  showProductPhoto(0);
  if (!productDialog.open) productDialog.showModal();
}

grid.addEventListener('click', event => {
  const messageButton = event.target.closest('.message-seller-button');
  if (messageButton) { event.stopPropagation(); const product=allListings.find(item=>String(item.id)===String(messageButton.dataset.productId)); if(product) startChatForProduct(product); return; }
  const sellerButton = event.target.closest('.seller-open');
  if (sellerButton) { event.stopPropagation(); openSellerStorefront(sellerButton.dataset.sellerId); return; }
  if (event.target.closest('a, button')) return;
  const card = event.target.closest('.product-card');
  if (card) openProductDetails(card.dataset.productId);
});
grid.addEventListener('keydown', event => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const card = event.target.closest('.product-card');
  if (!card) return;
  event.preventDefault();
  openProductDetails(card.dataset.productId);
});
document.getElementById('closeProductDialog').addEventListener('click', () => productDialog.close());
document.getElementById('detailSellerLink').addEventListener('click', () => openSellerStorefront(document.getElementById('detailSellerLink').dataset.sellerId));
document.getElementById('messageSellerButton').addEventListener('click',()=>{if(activeProduct)startChatForProduct(activeProduct);});
const sellerDialog = document.getElementById('sellerDialog');
document.getElementById('closeSellerDialog').addEventListener('click', () => sellerDialog.close());
document.getElementById('sellerDirectory').addEventListener('click', event => { const card = event.target.closest('[data-seller-id]'); if (card) openSellerStorefront(card.dataset.sellerId); });
document.getElementById('galleryPrev').addEventListener('click', () => showProductPhoto(activePhotoIndex - 1));
document.getElementById('galleryNext').addEventListener('click', () => showProductPhoto(activePhotoIndex + 1));
document.getElementById('galleryThumbnails').addEventListener('click', event => {
  const thumb = event.target.closest('[data-photo-index]');
  if (thumb) showProductPhoto(Number(thumb.dataset.photoIndex));
});
productDialog.addEventListener('click', event => {
  if (event.target === productDialog) productDialog.close();
});


let allListings = [];

const chatDialog=document.getElementById('chatDialog');
const chatList=document.getElementById('chatConversationList');
const chatMessages=document.getElementById('chatMessages');
function chatTime(value){return new Date(value).toLocaleTimeString('en-KE',{hour:'2-digit',minute:'2-digit'});}
function chatDate(value){const d=new Date(value);return d.toLocaleDateString('en-KE',{day:'numeric',month:'short'});}
function stopChatRealtime(){if(activeChatChannel){db.removeChannel(activeChatChannel);activeChatChannel=null;}}
function setChatUnread(count){
 const badge=document.getElementById('chatUnreadCount');
 badge.textContent=count>99?'99+':String(count);
 badge.classList.toggle('hidden',!count);
}
async function refreshChatUnread(){
 if(!currentUser){setChatUnread(0);return;}
 const out=await db.from('marketplace_messages').select('id',{count:'exact',head:true}).neq('sender_id',currentUser.id).is('read_at',null);
 if(!out.error)setChatUnread(out.count||0);
}
function startChatInboxRealtime(){
 if(inboxChatChannel)db.removeChannel(inboxChatChannel);
 if(!currentUser){inboxChatChannel=null;return;}
 inboxChatChannel=db.channel('chat-inbox-'+currentUser.id).on('postgres_changes',{event:'INSERT',schema:'public',table:'marketplace_messages'},async payload=>{
  await refreshChatUnread();
  if(chatDialog.open)await loadChatInbox();
  if(activeChatConversation?.id===payload.new.conversation_id)await loadChatMessages();
 }).subscribe();
}
async function loadChatInbox(){
 if(!currentUser){chatList.innerHTML='<p class="chat-inbox-empty">Log in to view your messages.</p>';return;}
 document.getElementById('chatInboxStatus').textContent='Loading your conversations…';
 const out=await db.from('marketplace_conversations').select('id,buyer_id,seller_id,product_id,updated_at').or('buyer_id.eq.'+currentUser.id+',seller_id.eq.'+currentUser.id).order('updated_at',{ascending:false});
 if(out.error){document.getElementById('chatInboxStatus').textContent='Could not load conversations. '+out.error.message;return;}
 chatConversations=out.data||[];
 if(!chatConversations.length){chatList.innerHTML='<p class="chat-inbox-empty">No conversations yet. Open a product and tap “Message seller” to start one.</p>';document.getElementById('chatInboxStatus').textContent='Your private conversations appear here.';setChatUnread(0);return;}
 const ids=chatConversations.map(c=>c.id);
 const [unread,last]=await Promise.all([
  db.from('marketplace_messages').select('conversation_id').in('conversation_id',ids).neq('sender_id',currentUser.id).is('read_at',null),
  db.from('marketplace_messages').select('conversation_id,body,sender_id,created_at').in('conversation_id',ids).order('created_at',{ascending:false})
 ]);
 const unreadCounts=new Map(),latest=new Map();
 (unread.data||[]).forEach(m=>unreadCounts.set(m.conversation_id,(unreadCounts.get(m.conversation_id)||0)+1));
 (last.data||[]).forEach(m=>{if(!latest.has(m.conversation_id))latest.set(m.conversation_id,m);});
 const partnerIds=[...new Set(chatConversations.map(c=>c.buyer_id===currentUser.id?c.seller_id:c.buyer_id))];
 const productIds=[...new Set(chatConversations.map(c=>c.product_id))];
 const [profiles,products]=await Promise.all([
  db.from('profiles').select('id,display_name,avatar_url').in('id',partnerIds),
  db.from('products').select('id,title').in('id',productIds)
 ]);
 const partnerMap=new Map((profiles.data||[]).map(p=>[p.id,p]));
 const productMap=new Map((products.data||[]).map(p=>[p.id,p]));
 const unreadTotal=[...unreadCounts.values()].reduce((a,b)=>a+b,0);setChatUnread(unreadTotal);
 document.getElementById('chatInboxStatus').textContent=chatConversations.length+' '+(chatConversations.length===1?'conversation':'conversations');
 chatList.innerHTML=chatConversations.map(c=>{
  const partnerId=c.buyer_id===currentUser.id?c.seller_id:c.buyer_id,p=partnerMap.get(partnerId)||{},lastMessage=latest.get(c.id),count=unreadCounts.get(c.id)||0;
  const title='Direct message · any listing';
  const avatar=p.avatar_url?'<img src="'+escapeHtml(p.avatar_url)+'" alt="">':escapeHtml((p.display_name||'CM').trim().split(/\s+/).map(x=>x[0]).slice(0,2).join('').toUpperCase());
  const preview=lastMessage?(lastMessage.sender_id===currentUser.id?'You: ':'')+lastMessage.body:'Start the conversation';
  return '<button type="button" class="chat-conversation-item '+(activeChatConversation?.id===c.id?'active':'')+'" data-conversation-id="'+c.id+'"><span class="chat-list-avatar">'+avatar+'</span><span class="chat-list-copy"><strong>'+escapeHtml(p.display_name||'COMRADE MKT member')+'</strong><small>'+escapeHtml(title)+'</small><span>'+escapeHtml(preview)+'</span></span><span class="chat-list-meta">'+(lastMessage?chatDate(lastMessage.created_at):'')+(count?'<b>'+count+'</b>':'')+'</span></button>';
 }).join('');
}
async function loadChatMessages(){
 if(!activeChatConversation||!currentUser)return;
 const out=await db.from('marketplace_messages').select('id,sender_id,body,created_at').eq('conversation_id',activeChatConversation.id).order('created_at',{ascending:true});
 if(out.error){chatMessages.innerHTML='<p class="chat-inbox-empty">Could not load messages: '+escapeHtml(out.error.message)+'</p>';return;}
 chatMessages.innerHTML=(out.data||[]).map(m=>'<div class="chat-message-row '+(m.sender_id===currentUser.id?'mine':'theirs')+'"><div class="chat-message-bubble">'+escapeHtml(m.body).replace(/\n/g,'<br>')+'<small>'+chatTime(m.created_at)+'</small></div></div>').join('')||'<p class="chat-first-message">This is the beginning of your conversation. Say hello!</p>';
 chatMessages.scrollTop=chatMessages.scrollHeight;
 await db.from('marketplace_messages').update({read_at:new Date().toISOString()}).eq('conversation_id',activeChatConversation.id).neq('sender_id',currentUser.id).is('read_at',null);
 await refreshChatUnread();
}
async function openChatThread(conversationId){
 if(!currentUser)return;
 const c=chatConversations.find(x=>x.id===conversationId);
 if(!c)return;
 activeChatConversation=c;
 const partnerId=c.buyer_id===currentUser.id?c.seller_id:c.buyer_id;
 let partner=profileMap.get(partnerId);
 if(!partner){const p=await db.from('profiles').select('id,display_name,avatar_url').eq('id',partnerId).maybeSingle();partner=p.data||{display_name:'COMRADE MKT member'};}
 const product=allListings.find(p=>p.id===c.product_id);
 document.getElementById('chatPartnerName').textContent=partner.display_name||'COMRADE MKT member';
 document.getElementById('chatPartnerAvatar').innerHTML=partner.avatar_url?'<img src="'+escapeHtml(partner.avatar_url)+'" alt="">':escapeHtml((partner.display_name||'CM').trim().split(/\s+/).map(x=>x[0]).slice(0,2).join('').toUpperCase());
 document.getElementById('chatPartnerStatus').textContent='Private conversation';
 document.getElementById('chatProductContext').textContent='One private DM for all listings from this seller';
 document.getElementById('chatEmptyState').classList.add('hidden');
 document.getElementById('chatActiveThread').classList.remove('hidden');
 chatDialog.classList.add('thread-open');
 await loadChatMessages();
 stopChatRealtime();
 activeChatChannel=db.channel('chat-'+c.id).on('postgres_changes',{event:'INSERT',schema:'public',table:'marketplace_messages',filter:'conversation_id=eq.'+c.id},async payload=>{
  if(activeChatConversation?.id!==c.id)return;
  await loadChatMessages();await loadChatInbox();
 }).subscribe();
 await loadChatInbox();
}
async function openChatCenter(conversationId=null){
 if(!currentUser){openAuth('login');document.getElementById('authMessage').textContent='Log in to access Comrade Chat.';return;}
 await refreshSuspensionAccess();
 if(currentProfile?.is_suspended)return;
 if(!chatDialog.open)chatDialog.showModal();
 chatDialog.classList.remove('thread-open');
 document.getElementById('chatActiveThread').classList.add('hidden');
 document.getElementById('chatEmptyState').classList.remove('hidden');
 await loadChatInbox();
 if(conversationId)await openChatThread(conversationId);
 else if(chatConversations.length)await openChatThread(chatConversations[0].id);
}
async function startChatForProduct(product){
 if(!product)return;
 if(!currentUser){pendingChatProductId=product.id;openAuth('login');document.getElementById('authMessage').textContent='Log in or create an account before messaging a seller.';return;}
 if(currentUser.id===product.seller_id){alert('You cannot message yourself about your own listing.');return;}
 if(product.status&&product.status!=='active'){alert('This listing is no longer available for new conversations.');return;}
 await refreshSuspensionAccess();if(currentProfile?.is_suspended)return;
 // One direct conversation per buyer/seller pair, regardless of which listing is being discussed.
 let existing=await db.from('marketplace_conversations').select('id,buyer_id,seller_id,product_id,updated_at').eq('buyer_id',currentUser.id).eq('seller_id',product.seller_id).maybeSingle();
 if(existing.error){alert('Chat is not ready yet. Please try again after the database setup is complete.');return;}
 let conversation=existing.data;
 if(!conversation){
  const created=await db.from('marketplace_conversations').insert({buyer_id:currentUser.id,seller_id:product.seller_id,product_id:product.id}).select('id,buyer_id,seller_id,product_id,updated_at').single();
  if(created.error){
   if(created.error.code==='23505'){const retry=await db.from('marketplace_conversations').select('id,buyer_id,seller_id,product_id,updated_at').eq('buyer_id',currentUser.id).eq('seller_id',product.seller_id).maybeSingle();conversation=retry.data;}
   else{alert('Could not start chat: '+created.error.message);return;}
  }else conversation=created.data;
 }
 if(!conversation){alert('Could not open this conversation. Please try again.');return;}
 await openChatCenter(conversation.id);
}
document.getElementById('chatButton').addEventListener('click',()=>openChatCenter());
document.getElementById('closeChat').addEventListener('click',()=>{stopChatRealtime();chatDialog.close();});
chatDialog.addEventListener('click',e=>{if(e.target===chatDialog){stopChatRealtime();chatDialog.close();}});
chatList.addEventListener('click',e=>{const item=e.target.closest('[data-conversation-id]');if(item)openChatThread(item.dataset.conversationId);});
document.getElementById('chatBackButton').addEventListener('click',()=>{chatDialog.classList.remove('thread-open');document.getElementById('chatActiveThread').classList.add('hidden');document.getElementById('chatEmptyState').classList.remove('hidden');stopChatRealtime();loadChatInbox();});
document.getElementById('chatMessageForm').addEventListener('submit',async e=>{
 e.preventDefault();if(!currentUser||!activeChatConversation)return;
 const form=e.currentTarget,field=form.elements.body,button=form.querySelector('button[type="submit"]'),body=field.value.trim();
 if(!body)return;
 button.disabled=true;
 const out=await db.from('marketplace_messages').insert({conversation_id:activeChatConversation.id,sender_id:currentUser.id,body});
 if(out.error){alert('Message not sent: '+out.error.message);}else{field.value='';await loadChatMessages();await loadChatInbox();}
 button.disabled=false;field.focus();
});



/* Device push notifications */
const PUSH_VAPID_PUBLIC_KEY='BHaarE8Kh7CkCNqXJThCVFrOQ7CRc16BYvoPdZrSk8FMdpLUn5ev_nMPmOnBSQmYnlV1UvQukIZgwOa5bXO2FN0';
const pushStatus=document.getElementById('pushNotificationStatus');
const pushButton=document.getElementById('enablePushNotifications');
function urlBase64ToUint8Array(value){
 const padding='='.repeat((4-value.length%4)%4);
 const raw=atob((value+padding).replace(/-/g,'+').replace(/_/g,'/'));
 return Uint8Array.from([...raw].map(c=>c.charCodeAt(0)));
}
async function refreshPushControl(){
 if(!pushButton||!pushStatus)return;
 if(!currentUser){pushButton.disabled=true;pushButton.textContent='Log in to enable notifications';pushStatus.textContent='Sign in to receive alerts on this device.';return;}
 pushButton.disabled=false;
 if(!('serviceWorker' in navigator)||!('PushManager' in window)){pushButton.disabled=true;pushButton.textContent='Push not supported';pushStatus.textContent='This browser does not support web push notifications.';return;}
 const registration=await navigator.serviceWorker.ready;
 const subscription=await registration.pushManager.getSubscription();
 pushButton.textContent=subscription?'Turn off phone notifications':'Enable phone notifications';
 pushStatus.textContent=subscription?'Phone notifications are enabled on this device.':'Get alerts for new messages and marketplace activity, even when the site is closed.';
}
async function enableDevicePush(){
 if(!currentUser){openAuth('login');return;}
 if(!('serviceWorker' in navigator)||!('PushManager' in window)){pushStatus.textContent='This browser does not support push notifications.';return;}
 pushButton.disabled=true;pushStatus.textContent='Setting up notifications…';
 try{
  const permission=await Notification.requestPermission();
  if(permission!=='granted'){pushStatus.textContent=permission==='denied'?'Notifications are blocked in your browser settings.':'Notification permission was not granted.';return;}
  const registration=await navigator.serviceWorker.ready;
  let subscription=await registration.pushManager.getSubscription();
  if(subscription){
   await subscription.unsubscribe();
   const removed=await db.from('marketplace_push_subscriptions').delete().eq('endpoint',subscription.endpoint).eq('user_id',currentUser.id);
   if(removed.error)throw removed.error;
   pushStatus.textContent='Phone notifications are now turned off on this device.';
  }else{
   subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:urlBase64ToUint8Array(PUSH_VAPID_PUBLIC_KEY)});
   const json=subscription.toJSON();
   const saved=await db.from('marketplace_push_subscriptions').upsert({user_id:currentUser.id,endpoint:json.endpoint,p256dh:json.keys.p256dh,auth:json.keys.auth,user_agent:navigator.userAgent},{onConflict:'endpoint'});
   if(saved.error){await subscription.unsubscribe();throw saved.error;}
   pushStatus.textContent='Phone notifications are enabled on this device.';
  }
 }catch(error){console.error('Push setup failed',error);pushStatus.textContent=error.message||'Could not set up phone notifications. Please try again.';}
 finally{await refreshPushControl();pushButton.disabled=false;}
}
pushButton?.addEventListener('click',enableDevicePush);
\n/* In-app notification centre */
const notificationDialog=document.getElementById('notificationDialog');
const notificationList=document.getElementById('notificationList');
let notificationRealtimeChannel=null;
function setNotificationUnread(count){
 const badge=document.getElementById('notificationUnreadCount');
 badge.textContent=count>99?'99+':String(count);
 badge.classList.toggle('hidden',!count);
}
async function refreshNotificationUnread(){
 if(!currentUser){setNotificationUnread(0);return;}
 const out=await db.from('marketplace_notifications').select('id',{count:'exact',head:true}).is('read_at',null);
 if(!out.error)setNotificationUnread(out.count||0);
}
function notificationDate(value){
 return new Date(value).toLocaleString('en-KE',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
}
function notificationIcon(type){
 return ({chat_message:'✉',transaction_request:'↗',transaction_completed:'✓',new_review:'★',listing_status:'▣',account_suspended:'!',account_reinstated:'✓'})[type]||'•';
}
async function loadNotifications(){
 if(!currentUser){notificationList.innerHTML='<p class="notification-empty">Log in to view your notifications.</p>';return;}
 const status=document.getElementById('notificationStatus');
 status.textContent='Loading your updates…';
 const out=await db.from('marketplace_notifications').select('id,notification_type,title,body,entity_id,created_at,read_at').order('created_at',{ascending:false}).limit(50);
 if(out.error){status.textContent='Could not load notifications: '+out.error.message;return;}
 const rows=out.data||[];
 status.textContent=rows.length?rows.length+' recent updates':'Your marketplace updates will appear here.';
 notificationList.innerHTML=rows.length?rows.map(n=>'<button type="button" class="notification-item '+(n.read_at?'':'unread')+'" data-notification-id="'+n.id+'" data-notification-type="'+escapeHtml(n.notification_type)+'" data-notification-entity="'+escapeHtml(n.entity_id||'')+'"><span class="notification-icon">'+notificationIcon(n.notification_type)+'</span><span class="notification-copy"><strong>'+escapeHtml(n.title)+'</strong><span>'+escapeHtml(n.body)+'</span><small>'+notificationDate(n.created_at)+'</small></span>'+(n.read_at?'':'<i class="notification-unread-dot"></i>')+'</button>').join(''):'<p class="notification-empty">No notifications yet. New messages and marketplace activity will show up here.</p>';
 await refreshNotificationUnread();
}
function startNotificationRealtime(){
 if(notificationRealtimeChannel)db.removeChannel(notificationRealtimeChannel);
 notificationRealtimeChannel=null;
 if(!currentUser)return;
 notificationRealtimeChannel=db.channel('notifications-'+currentUser.id).on('postgres_changes',{event:'INSERT',schema:'public',table:'marketplace_notifications',filter:'recipient_id=eq.'+currentUser.id},async()=>{
  await refreshNotificationUnread();
  if(notificationDialog.open)await loadNotifications();
 }).subscribe();
}
async function openNotificationCentre(){
 if(!currentUser){openAuth('login');document.getElementById('authMessage').textContent='Log in to view your notifications.';return;}
 await refreshSuspensionAccess();
 if(currentProfile?.is_suspended)return;
 if(!notificationDialog.open)notificationDialog.showModal();
 await loadNotifications();
}
document.getElementById('notificationButton').addEventListener('click',openNotificationCentre);
document.getElementById('closeNotifications').addEventListener('click',()=>notificationDialog.close());
notificationDialog.addEventListener('click',e=>{if(e.target===notificationDialog)notificationDialog.close();});
document.getElementById('markAllNotificationsRead').addEventListener('click',async()=>{
 if(!currentUser)return;
 const result=await db.from('marketplace_notifications').update({read_at:new Date().toISOString()}).is('read_at',null);
 if(result.error){document.getElementById('notificationStatus').textContent='Could not mark notifications read: '+result.error.message;return;}
 await loadNotifications();
});
notificationList.addEventListener('click',async e=>{
 const item=e.target.closest('[data-notification-id]');if(!item||!currentUser)return;
 const id=item.dataset.notificationId,type=item.dataset.notificationType,entity=item.dataset.notificationEntity;
 const result=await db.from('marketplace_notifications').update({read_at:new Date().toISOString()}).eq('id',id);
 if(result.error){alert('Could not update notification: '+result.error.message);return;}
 item.classList.remove('unread');item.querySelector('.notification-unread-dot')?.remove();await refreshNotificationUnread();
 if(type==='chat_message'&&entity){notificationDialog.close();await openChatCenter(entity);}
});

function memberLabel(profile) { return profile?.member_type === 'student' ? 'Student' : 'Community member'; }
function avatarHtml(profile, cls) {
  const name = profile?.display_name || 'COMRADE MKT member';
  const initials = name.trim().split(/\s+/).map(part => part[0]).slice(0,2).join('').toUpperCase() || 'CM';
  return profile?.avatar_url
    ? '<span class="' + cls + '"><img src="' + escapeHtml(profile.avatar_url) + '" alt="' + escapeHtml(name) + '"></span>'
    : '<span class="' + cls + '">' + escapeHtml(initials) + '</span>';
}
function renderSellerDirectory() {
  const ids = [...new Set(allListings.map(item => item.seller_id))];
  const sellers = ids.map(id => profileMap.get(id)).filter(profile => profile && !profile.is_suspended);
  document.getElementById('sellerDirectory').innerHTML = sellers.map(profile => {
    const count = allListings.filter(item => item.seller_id === profile.id).length;
    const place = profile.location || profile.campus || memberLabel(profile);
    return '<button type="button" class="seller-card" data-seller-id="' + escapeHtml(profile.id) + '">' +
      avatarHtml(profile,'seller-card-avatar') + '<span class="seller-card-copy"><strong>' +
      escapeHtml(profile.display_name || 'COMRADE MKT member') + '</strong><span>' +
      escapeHtml(place) + ' · ' + count + (count === 1 ? ' item' : ' items') + '</span></span></button>';
  }).join('');
  document.getElementById('sellerCount').textContent = sellers.length + (sellers.length === 1 ? ' seller' : ' sellers');
  document.getElementById('sellerStatus').textContent = sellers.length ? 'Discover active storefronts from across the COMRADE MKT community.' : 'No storefronts yet. The first active listing will open a seller storefront.';
}
async function loadProfiles() {
  const {data,error}=await db.from('profiles').select('id,display_name,avatar_url,member_type,campus,location,bio,created_at,is_suspended');
  if(error){console.warn('Could not load public seller profiles:',error);document.getElementById('sellerStatus').textContent='Seller profiles are temporarily unavailable. Please check the public profile access policy.';return;}
  profileMap=new Map((data||[]).map(profile=>[profile.id,profile]));
  currentProfile=currentUser ? (profileMap.get(currentUser.id)||null) : null;
  updateHeaderProfile();
  renderSellerDirectory();
  renderListings(allListings);
}

function sellerRatingLabel(average,count){
 if(average===null||average===undefined||!count)return 'No verified reviews yet';
 const value=Number(average),rounded=Math.max(0,Math.min(5,Math.round(value)));
 return '★'.repeat(rounded)+'☆'.repeat(5-rounded)+'  '+value.toFixed(1)+' / 5 · '+count+' '+(count===1?'review':'reviews');
}
async function loadSellerReviews(sellerId){
 const [reviewsResult,summaryResult]=await Promise.all([
  db.from('marketplace_reviews').select('reviewer_id,rating,review_text,created_at').eq('reviewee_id',sellerId).order('created_at',{ascending:false}).limit(30),
  db.from('marketplace_seller_rating_summary').select('average_rating,review_count').eq('seller_id',sellerId).maybeSingle()
 ]);
 if(reviewsResult.error)return {html:'<p class="modal-note">Reviews are temporarily unavailable. Please try again later.</p>',average:null,count:0};
 if(summaryResult.error)console.warn('Could not load seller rating summary:',summaryResult.error);
 const rows=reviewsResult.data||[];
 const average=summaryResult.data?.average_rating!==null&&summaryResult.data?.average_rating!==undefined
  ? Number(summaryResult.data.average_rating).toFixed(1)
  : (rows.length?(rows.reduce((sum,r)=>sum+r.rating,0)/rows.length).toFixed(1):null);
 const count=summaryResult.data?.review_count!==null&&summaryResult.data?.review_count!==undefined
  ? Number(summaryResult.data.review_count)
  : rows.length;
 return {average,count,html:rows.length?rows.map(r=>'<article class="review-card"><div><strong>'+escapeHtml(profileMap.get(r.reviewer_id)?.display_name||'Verified buyer')+'</strong><span>'+('★'.repeat(r.rating))+('☆'.repeat(5-r.rating))+'</span></div><p>'+escapeHtml(r.review_text||'Good transaction.')+'</p><small>'+new Date(r.created_at).toLocaleDateString('en-KE')+'</small></article>').join(''):'<p class="modal-note">No verified reviews yet.</p>'};
}
async function renderVerifiedReviewForm(sellerId,content){
 if(!currentUser||currentUser.id===sellerId)return;
 const t=await db.from('marketplace_transactions').select('id').eq('buyer_id',currentUser.id).eq('seller_id',sellerId).eq('status','completed').order('completed_at',{ascending:false}).limit(10);
 if(t.error||!t.data?.length)return;
 const ids=t.data.map(x=>x.id),old=await db.from('marketplace_reviews').select('transaction_id').eq('reviewer_id',currentUser.id).in('transaction_id',ids);
 const txid=ids.find(id=>!(old.data||[]).some(x=>x.transaction_id===id));if(!txid)return;
 const form=document.createElement('form');form.className='review-form';
 form.innerHTML='<h3>Review this seller</h3><label>Rating<select name="rating"><option value="5">★★★★★ Excellent</option><option value="4">★★★★☆ Good</option><option value="3">★★★☆☆ Average</option><option value="2">★★☆☆☆ Poor</option><option value="1">★☆☆☆☆ Very poor</option></select></label><label>Your experience<textarea name="review_text" maxlength="500" rows="2" placeholder="Share a helpful comment (optional)"></textarea></label><button class="button button-primary" type="submit">Submit verified review</button><p class="modal-note" role="status"></p>';
 form.addEventListener('submit',async e=>{e.preventDefault();const b=form.querySelector('button'),m=form.querySelector('.modal-note');b.disabled=true;
  const out=await db.from('marketplace_reviews').insert({transaction_id:txid,reviewer_id:currentUser.id,reviewee_id:sellerId,rating:Number(form.elements.rating.value),review_text:form.elements.review_text.value.trim()||null});
  if(out.error){m.textContent=out.error.message;b.disabled=false;}else{m.textContent='Verified review submitted.';const fresh=await loadSellerReviews(sellerId);document.getElementById('sellerReviewsList').innerHTML=fresh.html;document.getElementById('sellerRatingSummary').textContent=fresh.average?('★'.repeat(Math.round(Number(fresh.average)))+' '+fresh.average+' / 5 · '+fresh.count+' reviews'):'☆☆☆☆☆ No verified reviews yet';form.querySelector('button').remove();}
 });
 content.appendChild(form);
}
async function loadPendingSellerConfirmations(sellerId,content){
 if(!currentUser||currentUser.id!==sellerId)return;
 const out=await db.from('marketplace_transactions').select('id,product_id,created_at').eq('seller_id',sellerId).eq('status','pending').order('created_at',{ascending:false});
 if(out.error||!out.data?.length)return;
 const section=document.createElement('section');section.className='seller-pending';
 section.innerHTML='<h3>Confirm completed sales</h3>'+out.data.map(t=>'<div class="transaction-row"><strong>'+escapeHtml(allListings.find(p=>p.id===t.product_id)?.title||'Marketplace item')+'</strong><span>Buyer reported a completed purchase</span><button class="button button-primary" data-confirm="'+t.id+'">Confirm sale</button></div>').join('');
 section.addEventListener('click',async e=>{const b=e.target.closest('[data-confirm]');if(!b)return;b.disabled=true;const result=await db.from('marketplace_transactions').update({seller_confirmed:true}).eq('id',b.dataset.confirm);if(result.error){alert(result.error.message);b.disabled=false;}else{b.closest('.transaction-row').remove();}});
 content.prepend(section);
}
document.getElementById('recordTransactionButton').addEventListener('click',async()=>{
 if(!currentUser||!activeProduct)return;const b=document.getElementById('recordTransactionButton'),m=document.getElementById('transactionMessage');b.disabled=true;m.textContent='Sending confirmation request to seller…';
 const out=await db.from('marketplace_transactions').insert({product_id:activeProduct.id,buyer_id:currentUser.id,seller_id:activeProduct.seller_id});
 if(out.error)m.textContent='Could not record: '+out.error.message;else m.textContent='Purchase recorded. The seller must confirm it before you can review them.';
 b.disabled=false;
});

async function openSellerStorefront(sellerId) {
  if(!sellerId)return;
  let profile=profileMap.get(sellerId);
  if(!profile){
    const result=await db.from('profiles').select('id,display_name,avatar_url,member_type,campus,location,bio,created_at,is_suspended').eq('id',sellerId).maybeSingle();
    if(result.error||!result.data){alert('This seller profile is not available yet.');return;}
    profile=result.data;profileMap.set(sellerId,profile);
  }
  const products=allListings.filter(item=>item.seller_id===sellerId);
  if(profile.is_suspended){alert('This account is temporarily suspended while an admin review is in progress.');return;}
  const location=[profile.location,profile.campus].filter(Boolean).join(' · ');
  const content=document.getElementById('sellerProfileContent');
  content.innerHTML='<div class="store-profile">'+avatarHtml(profile,'store-avatar')+'<div><h2>'+escapeHtml(profile.display_name||'COMRADE MKT member')+'</h2><p class="store-meta">'+escapeHtml(memberLabel(profile)+(location?' · '+location:''))+'</p><p class="store-meta">Member since '+new Date(profile.created_at).toLocaleDateString('en-KE',{month:'short',year:'numeric'})+'</p><p class="store-rating" id="sellerRatingSummary">Loading seller rating…</p></div></div>'+
    (profile.bio?'<p class="store-bio">'+escapeHtml(profile.bio)+'</p>':'')+
    '<div class="store-safety-actions"><button type="button" class="button button-outline" id="reportSellerButton">⚑ Report this profile</button><span class="store-safety-note">Reports are reviewed confidentially.</span></div>'+
    '<div class="store-products-heading"><h3>Available items</h3><span class="listing-count">'+products.length+' active</span></div>'+
    (products.length?'<div class="store-products">'+products.map(item=>{
      const photo=Array.isArray(item.image_urls)&&item.image_urls.length?'<img src="'+escapeHtml(item.image_urls[0])+'" alt="'+escapeHtml(item.title)+'">':'<div class="store-product-photo">'+(categoryEmoji[item.category]||'📦')+'</div>';
      return '<article class="store-product" data-product-id="'+escapeHtml(item.id)+'">'+photo+'<div class="store-product-copy"><strong>'+escapeHtml(item.title)+'</strong><span>'+money(item.price)+'</span></div></article>';
    }).join('')+'</div>':'<p class="modal-note">This member has not published any active items yet.</p>');
  const reviewData=await loadSellerReviews(sellerId);
  document.getElementById('sellerRatingSummary').textContent=reviewData.average?('★'.repeat(Math.round(Number(reviewData.average)))+' '+reviewData.average+' / 5 · '+reviewData.count+' reviews'):'☆☆☆☆☆ No verified reviews yet';
  content.insertAdjacentHTML('beforeend','<section class="store-reviews"><div class="store-products-heading"><h3>Seller reviews</h3><span class="listing-count">'+reviewData.count+' total</span></div><div id="sellerReviewsList">'+reviewData.html+'</div></section>');
  await renderVerifiedReviewForm(sellerId,content);
  await loadPendingSellerConfirmations(sellerId,content);
  const reportButton=document.getElementById('reportSellerButton');
  if(reportButton){reportButton.addEventListener('click',()=>openProfileReport(sellerId));}
  content.querySelectorAll('.store-product').forEach(card=>card.addEventListener('click',()=>{
    sellerDialog.close();openProductDetails(card.dataset.productId);
  }));
  if(!sellerDialog.open)sellerDialog.showModal();
}

async function loadListings() {
  setStatus('Loading live marketplace listings…');
  const { data, error } = await db.from('products').select('id,seller_id,title,description,price,category,condition,seller_whatsapp,image_urls,status,created_at').eq('status','active').order('created_at',{ascending:false});
  if (error) { setStatus('Could not load listings. Check your Supabase table policies and connection.'); console.error(error); return; }
  allListings = (data || []).filter(item => !profileMap.get(item.seller_id)?.is_suspended);
  await loadProfiles();
  renderListings(allListings);
  setStatus(allListings.length ? 'Live listings from the COMRADE MKT database.' : 'No listings yet. Sign in and publish the first item.');
  if(currentUser&&pendingChatProductId){const product=allListings.find(p=>String(p.id)===String(pendingChatProductId));if(product){pendingChatProductId=null;await startChatForProduct(product);}}
}

function updateHeaderProfile(){
 const button=document.getElementById('profileButton'), avatar=document.getElementById('headerAvatar');
 if(!currentUser){avatar.textContent='♙';button.title='Log in or create an account';button.setAttribute('aria-label','Log in or create an account');return;}
 const p=currentProfile||{display_name:currentUser.user_metadata?.display_name||'My profile'};
 avatar.innerHTML=p.avatar_url?'<img src="'+escapeHtml(p.avatar_url)+'" alt="">':escapeHtml((p.display_name||'Me').trim().split(/\s+/).map(x=>x[0]).slice(0,2).join('').toUpperCase());
 button.title='Your profile';button.setAttribute('aria-label','Edit your profile');
}
function showProfileAvatar(url){
 const box=document.getElementById('profileAvatarPreview');
 if(url){box.innerHTML='<img src="'+escapeHtml(url)+'" alt="Profile photo">';return;}
 const name=document.querySelector('#profileForm [name="display_name"]').value||'CM';
 box.textContent=name.trim().split(/\s+/).map(x=>x[0]).slice(0,2).join('').toUpperCase();
}

async function loadProfileTransactionConfirmations(){
 const box=document.getElementById('profileTransactions');if(!currentUser)return;
 const out=await db.from('marketplace_transactions').select('id,product_id,created_at').eq('seller_id',currentUser.id).eq('status','pending').order('created_at',{ascending:false});
 if(out.error){box.innerHTML='<p class="modal-note">Transaction confirmations will appear after the database upgrade is activated.</p>';return;}
 if(!out.data?.length){box.innerHTML='<p class="modal-note">No pending sale confirmations.</p>';return;}
 box.innerHTML=out.data.map(t=>'<div class="transaction-row"><strong>'+escapeHtml(allListings.find(p=>p.id===t.product_id)?.title||'Marketplace item')+'</strong><span>Buyer says the purchase is complete.</span><button type="button" class="button button-primary" data-confirm-sale="'+t.id+'">Confirm sale</button></div>').join('');
 box.querySelectorAll('[data-confirm-sale]').forEach(button=>button.addEventListener('click',async()=>{
  button.disabled=true;const result=await db.from('marketplace_transactions').update({seller_confirmed:true}).eq('id',button.dataset.confirmSale);
  if(result.error){alert(result.error.message);button.disabled=false;}else loadProfileTransactionConfirmations();
 }));
}

async function openProfileEditor(){
 if(!currentUser){openAuth('login');return;}
 if(!currentProfile)await loadProfiles();
 const p=currentProfile||{},form=document.getElementById('profileForm');
 form.elements.display_name.value=p.display_name||currentUser.user_metadata?.display_name||'';
 form.elements.member_type.value=p.member_type||'community';form.elements.location.value=p.location||'';
 form.elements.campus.value=p.campus||'';form.elements.bio.value=p.bio||'';
 loadProfileTransactionConfirmations();
 selectedAvatarFile=null;document.getElementById('avatarInput').value='';
 showProfileAvatar(p.avatar_url||'');document.getElementById('profileMessage').textContent='';
 if(!profileDialog.open)profileDialog.showModal();
}

const reportDialog=document.getElementById('reportDialog');
let reportedProfileId=null;
function openProfileReport(profileId){
 if(!currentUser){openAuth('login');document.getElementById('authMessage').textContent='Log in before reporting a profile.';return;}
 if(profileId===currentUser.id){alert('You cannot report your own profile.');return;}
 reportedProfileId=profileId;document.getElementById('reportForm').reset();document.getElementById('reportMessage').textContent='';
 if(!reportDialog.open)reportDialog.showModal();
}
document.getElementById('closeReport').addEventListener('click',()=>reportDialog.close());
document.getElementById('reportForm').addEventListener('submit',async event=>{
 event.preventDefault();if(!currentUser||!reportedProfileId)return;
 const form=event.currentTarget,button=form.querySelector('button[type="submit"]'),message=document.getElementById('reportMessage');
 button.disabled=true;message.textContent='Submitting confidential report…';
 const result=await db.from('profile_reports').insert({reported_user_id:reportedProfileId,reporter_id:currentUser.id,reason:form.elements.reason.value,details:form.elements.details.value.trim()});
 if(result.error){message.textContent=result.error.code==='23505'?'You already have an open report about this profile. Our team will review it.':'Could not submit report: '+result.error.message;button.disabled=false;return;}
 message.textContent='Report submitted. The COMRADE MKT admin team has been notified for review.';
 button.textContent='Report submitted';setTimeout(()=>{if(reportDialog.open)reportDialog.close();button.disabled=false;button.textContent='Submit confidential report';},1200);
});

document.getElementById('checkSuspensionButton').addEventListener('click',refreshSuspensionAccess);
document.getElementById('suspensionLogoutButton').addEventListener('click',async()=>{await db.auth.signOut();currentUser=null;currentProfile=null;document.getElementById('suspensionDialog').close();await refreshSession();});
document.getElementById('profileButton').addEventListener('click',openProfileEditor);
document.getElementById('closeProfile').addEventListener('click',()=>profileDialog.close());
document.getElementById('avatarInput').addEventListener('change',e=>{
 const f=e.target.files?.[0]||null;if(!f){selectedAvatarFile=null;showProfileAvatar(currentProfile?.avatar_url||'');return;}
 if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>5*1024*1024){alert('Choose a JPG, PNG or WebP image under 5 MB.');e.target.value='';return;}
 selectedAvatarFile=f;showProfileAvatar(URL.createObjectURL(f));
});
document.getElementById('profileForm').addEventListener('submit',async e=>{
 e.preventDefault();if(!currentUser)return;
 const f=e.currentTarget,b=document.getElementById('saveProfileButton'),m=document.getElementById('profileMessage');
 b.disabled=true;m.textContent='Saving profile…';
 try{
  let avatar=currentProfile?.avatar_url||null;
  if(selectedAvatarFile){
   const ext=selectedAvatarFile.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g,'')||'jpg';
   const path=currentUser.id+'/avatar-'+crypto.randomUUID()+'.'+ext;
   const up=await db.storage.from('product-images').upload(path,selectedAvatarFile,{cacheControl:'3600',contentType:selectedAvatarFile.type,upsert:false});
   if(up.error)throw up.error;
   avatar=db.storage.from('product-images').getPublicUrl(path).data.publicUrl;
  }
  const patch={display_name:f.elements.display_name.value.trim(),member_type:f.elements.member_type.value,location:f.elements.location.value.trim()||null,campus:f.elements.campus.value.trim()||null,bio:f.elements.bio.value.trim()||null,avatar_url:avatar};
  const out=await db.from('profiles').update(patch).eq('id',currentUser.id).select('id,display_name,avatar_url,member_type,campus,location,bio,created_at,is_suspended').single();
  if(out.error)throw out.error;
  currentProfile=out.data;profileMap.set(out.data.id,out.data);updateHeaderProfile();renderSellerDirectory();renderListings(allListings);
  m.textContent='Profile saved.';selectedAvatarFile=null;setTimeout(()=>{if(profileDialog.open)profileDialog.close()},500);
 }catch(err){m.textContent='Could not save: '+err.message;}finally{b.disabled=false;}
});
document.getElementById('profileLogoutButton').addEventListener('click',async()=>{
 const out=await db.auth.signOut();if(out.error){alert(out.error.message);return;}
 profileDialog.close();currentUser=null;currentProfile=null;updateHeaderProfile();await refreshSession();
});

async function refreshSuspensionAccess(){
 const gate=document.getElementById('suspensionDialog');
 if(!currentUser){if(gate.open)gate.close();currentProfile=null;return;}
 const {data,error}=await db.from('profiles').select('id,display_name,is_suspended,suspension_reason').eq('id',currentUser.id).maybeSingle();
 if(error){console.warn('Could not verify account status:',error);return;}
 currentProfile=data||null;
 if(currentProfile?.is_suspended){
  document.getElementById('suspensionReason').textContent=currentProfile.suspension_reason||'Your account has been temporarily suspended while we review a safety concern.';
  await loadMySuspensionAppeal();
  if(!gate.open)gate.showModal();
 }else if(gate.open){gate.close();}
}
async function loadMySuspensionAppeal(){
 const box=document.getElementById('appealStatus');
 const {data,error}=await db.from('suspension_appeals').select('status,created_at,admin_response,reviewed_at').eq('user_id',currentUser.id).order('created_at',{ascending:false}).limit(1).maybeSingle();
 if(error){box.textContent='You can still submit an appeal. '+error.message;return;}
 if(!data){box.textContent='No review request has been submitted yet.';return;}
 box.textContent='Your latest request is '+data.status+'. Submitted '+new Date(data.created_at).toLocaleString('en-KE')+'. '+(data.admin_response||'We aim to review appeals within 24 hours.');
 document.getElementById('appealSubmitButton').disabled=['pending','reviewing'].includes(data.status);
 document.getElementById('appealSubmitButton').textContent=['pending','reviewing'].includes(data.status)?'Review request submitted':'Submit another review request';
}
document.getElementById('suspensionAppealForm').addEventListener('submit',async event=>{
 event.preventDefault();if(!currentUser||!currentProfile?.is_suspended)return;
 const form=event.currentTarget,button=document.getElementById('appealSubmitButton'),message=document.getElementById('appealStatus');
 button.disabled=true;message.textContent='Submitting your review request…';
 const result=await db.from('suspension_appeals').insert({user_id:currentUser.id,explanation:form.elements.explanation.value.trim(),supporting_information:form.elements.supporting_information.value.trim()||null});
 if(result.error){message.textContent=result.error.code==='23505'?'You already have a review request awaiting a decision.':result.error.message;button.disabled=false;return;}
 form.reset();message.textContent='Your appeal has been submitted. We aim to review it within 24 hours.';button.textContent='Review request submitted';
});
async function refreshSession() {
  const { data } = await db.auth.getSession();
  currentUser = data.session?.user || null;
  await refreshSuspensionAccess();
  updateHeaderProfile();
  document.getElementById('sellTopButton').textContent = currentUser ? '＋ Sell an item' : '＋ Sell an item';
  renderListings(allListings);
  if(currentUser){refreshChatUnread();startChatInboxRealtime();refreshNotificationUnread();startNotificationRealtime();refreshPushControl();}
}

document.getElementById('authSwitch').addEventListener('click', () => { authMode = authMode === 'login' ? 'register' : 'login'; updateAuthForm(); });
document.getElementById('closeAuth').addEventListener('click', () => authDialog.close());
document.getElementById('authForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = new FormData(event.currentTarget);
  const email = String(form.get('email')).trim();
  const password = String(form.get('password'));
  const button = document.getElementById('authSubmit');
  const message = document.getElementById('authMessage');
  button.disabled = true; message.textContent = 'Please wait…';
  try {
    if (authMode === 'register') {
      const display_name = String(form.get('display_name')).trim();
      const member_type = String(form.get('member_type') || 'community');
      const location = String(form.get('location') || '').trim();
      const campus = String(form.get('campus') || '').trim();
      const { data, error } = await db.auth.signUp({ email, password, options: { data: { display_name, member_type, location, campus: campus || null } } });
      if (error) throw error;
      if (!data.session) { message.textContent = 'Account created. Check your email for the verification link, then log in.'; }
      else { message.textContent = 'Account created successfully.'; authDialog.close(); }
    } else {
      const { error } = await db.auth.signInWithPassword({ email, password });
      if (error) throw error;
      authDialog.close(); event.currentTarget.reset();
    }
  } catch (error) { message.textContent = error.message || 'Something went wrong. Please try again.'; }
  finally { button.disabled = false; await refreshSession(); if(currentUser&&pendingChatProductId){const product=allListings.find(p=>String(p.id)===String(pendingChatProductId));if(product){pendingChatProductId=null;await startChatForProduct(product);}} }
});

document.getElementById('categoryFilters').addEventListener('click', event => {
  const button = event.target.closest('[data-category]'); if (!button) return;
  activeCategory = button.dataset.category;
  document.querySelectorAll('.filter').forEach(el => el.classList.toggle('active', el === button));
  renderListings(allListings);
});
searchInput.addEventListener('input', () => renderListings(allListings));
conditionFilter.addEventListener('change', () => renderListings(allListings));
document.getElementById('searchButton').addEventListener('click', () => renderListings(allListings));
document.getElementById('clearFilters').addEventListener('click', () => {
  searchInput.value = ''; conditionFilter.value = 'All'; activeCategory = 'All';
  document.querySelectorAll('.filter').forEach(el => el.classList.toggle('active', el.dataset.category === 'All'));
  renderListings(allListings);
});

function openSellDialog() {
  if (!currentUser) { openAuth('login'); document.getElementById('authMessage').textContent = 'Log in or create an account before publishing an item.'; return; }
  sellDialog.showModal();
}
['sellTopButton','sellHeroButton','sellBottomButton'].forEach(id => document.getElementById(id).addEventListener('click', openSellDialog));
document.getElementById('closeDialog').addEventListener('click', () => sellDialog.close());
const productImagesInput = document.getElementById('productImages');
productImagesInput.addEventListener('change', () => {
  const preview = document.getElementById('imagePreview');
  const files = Array.from(productImagesInput.files || []);
  preview.innerHTML = '';
  if (files.length > 5) { alert('Please choose no more than 5 photos.'); productImagesInput.value = ''; return; }
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (files.some(file => !allowedTypes.includes(file.type) || file.size > 5 * 1024 * 1024)) { alert('Each photo must be JPG, PNG or WebP and no larger than 5 MB.'); productImagesInput.value = ''; return; }
  files.forEach(file => {
    const url = URL.createObjectURL(file);
    const image = document.createElement('img');
    image.src = url; image.alt = 'Selected product photo preview';
    image.onload = () => URL.revokeObjectURL(url);
    preview.appendChild(image);
  });
});
document.getElementById('listingForm').addEventListener('submit', async event => {
  event.preventDefault();
  if (!currentUser) { sellDialog.close(); openAuth('login'); return; }
  if(currentProfile?.is_suspended){alert('Your account is suspended pending an admin review. You cannot publish listings during this period.');return;}
  const form = new FormData(event.currentTarget);
  const title = String(form.get('title')).trim();
  const price = Number(form.get('price'));
  const phone = String(form.get('seller_whatsapp')).trim();
  if (!title || !Number.isFinite(price) || price < 1 || !phone) return;
  const submit = event.currentTarget.querySelector('button[type="submit"]');
  submit.disabled = true; submit.textContent = 'Publishing…';
  const imageInput = document.getElementById('productImages');
  const selectedImages = Array.from(imageInput.files || []);
  if (selectedImages.length > 5) { alert('Please choose no more than 5 photos.'); submit.disabled = false; submit.textContent = 'Publish listing'; return; }
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
  const invalidImage = selectedImages.find(file => !allowedTypes.includes(file.type) || file.size > 5 * 1024 * 1024);
  if (invalidImage) { alert('Each photo must be JPG, PNG or WebP and no larger than 5 MB.'); submit.disabled = false; submit.textContent = 'Publish listing'; return; }
  const uploadedPaths = [];
  const imageUrls = [];
  try {
    for (const file of selectedImages) {
      const safeName = file.name.toLowerCase().replace(/[^a-z0-9._-]/g, '-');
      const path = currentUser.id + '/' + crypto.randomUUID() + '-' + safeName;
      const { error: uploadError } = await db.storage.from('product-images').upload(path, file, { cacheControl: '3600', contentType: file.type, upsert: false });
      if (uploadError) throw uploadError;
      uploadedPaths.push(path);
      const { data: publicData } = db.storage.from('product-images').getPublicUrl(path);
      imageUrls.push(publicData.publicUrl);
    }
    const payload = { seller_id: currentUser.id, title, description: String(form.get('description')).trim(), price, category: String(form.get('category')), condition: String(form.get('condition')), seller_whatsapp: phone, image_urls: imageUrls, status: 'active' };
    const { error: insertError } = await db.from('products').insert(payload);
    if (insertError) throw insertError;
  } catch (error) {
    if (uploadedPaths.length) {
      const { error: cleanupError } = await db.storage.from('product-images').remove(uploadedPaths);
      if (cleanupError) console.error('Could not clean up uploaded photos:', cleanupError);
    }
    submit.disabled = false; submit.textContent = 'Publish listing';
    alert('Could not publish listing: ' + error.message);
    return;
  }
  submit.disabled = false; submit.textContent = 'Publish listing';
  event.currentTarget.reset();
  document.getElementById('imagePreview').innerHTML = '';
  sellDialog.close();
  searchInput.value = ''; conditionFilter.value = 'All'; activeCategory = 'All';
  document.querySelectorAll('.filter').forEach(el => el.classList.toggle('active', el.dataset.category === 'All'));
  await loadListings(); document.getElementById('browse').scrollIntoView({behavior:'smooth'});
});

document.getElementById('closeInfo')?.addEventListener('click', () => document.getElementById('infoDialog').close());
document.getElementById('okInfo')?.addEventListener('click', () => document.getElementById('infoDialog').close());
document.getElementById('year').textContent = new Date().getFullYear();
db.auth.onAuthStateChange((_event, session) => {
  currentUser = session?.user || null;
  if(!currentUser)currentProfile=null;
  updateHeaderProfile();
  renderListings(allListings);
  if (currentUser) { loadProfiles(); refreshChatUnread(); startChatInboxRealtime(); refreshNotificationUnread(); startNotificationRealtime(); refreshPushControl(); const params=new URLSearchParams(location.search); const chatId=params.get('openChat'); if(chatId){history.replaceState({},'',location.pathname);setTimeout(()=>openChatCenter(chatId),700);}else if(params.get('openNotifications')){history.replaceState({},'',location.pathname);setTimeout(openNotificationCentre,700);} }
  else { refreshPushControl(); stopChatRealtime(); if(inboxChatChannel){db.removeChannel(inboxChatChannel);inboxChatChannel=null;} if(notificationRealtimeChannel){db.removeChannel(notificationRealtimeChannel);notificationRealtimeChannel=null;} setChatUnread(0); setNotificationUnread(0); }
});
(async () => { await refreshSession(); await loadListings(); })();
