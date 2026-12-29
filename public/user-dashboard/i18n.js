import { localeRegistry } from './locale-registry.js';
/* Language IDs, display names, and dictionary modules are shared with the API in locale-registry.js. */
(() => {
  'use strict';
  const dictionaries = {};
  const sourceByTranslation = new Map();
  async function loadDictionaries() {
    await Promise.all(Object.entries(localeRegistry).map(async ([locale, config]) => {
      const module = await import(config.dictionary);
      const dictionary = module.default || {};
      dictionaries[locale] = dictionary;
      for (const [source, translated] of Object.entries(dictionary)) {
        if (source !== translated && !sourceByTranslation.has(translated)) sourceByTranslation.set(translated, source);
      }
    }));
  }
  const attrNames = ['aria-label','title','placeholder','alt'];
  const defaultLanguage = Object.keys(localeRegistry)[0] || 'en-US';
  const getLanguage = () => localeRegistry[window.dotisLocale?.()] ? window.dotisLocale() : defaultLanguage;
  function translate(value) {
    const clean = String(value ?? '');
    const leading = clean.match(/^\s*/)?.[0] || '', trailing = clean.match(/\s*$/)?.[0] || '';
    const key = clean.trim();
    if (!key) return clean;
    const language = getLanguage();
    const source = sourceByTranslation.get(key) || key;
    const dictionary = dictionaries[language] || {};
    let result = language === defaultLanguage ? source : dictionary[source] || dynamicTranslation(language, source, dictionary) || source;
    return leading + result + trailing;
  }
  function dynamicTranslation(language, value, dictionary) {
    if (language !== 'de-DE') return '';
    let match;
    if ((match=value.match(/^(\d+) running$/))) return `${match[1]} aktiv`;
    if ((match=value.match(/^(\d+) campaigns?$/))) return `${match[1]} Kampagnen`;
    if ((match=value.match(/^([\d.,]+) supporters? · (\d+)% of goal$/))) return `${match[1]} Unterstützende · ${match[2]} % des Ziels`;
    if ((match=value.match(/^(\d+) participants?$/))) return `${match[1]} Teilnehmende`;
    if ((match=value.match(/^(\d+) unread$/))) return `${match[1]} ungelesen`;
    if ((match=value.match(/^([\d.,]+) pts raised$/))) return `${match[1]} Punkte gesammelt`;
    if ((match=value.match(/^In split · (\d+)%$/))) return `In der Aufteilung · ${match[1]} %`;
    if ((match=value.match(/^([\d.,]+) of ([\d.,]+) Dotis Points · (\d+)%$/))) return `${match[1]} von ${match[2]} Dotis-Punkten · ${match[3]} %`;
    if ((match=value.match(/^([\d.,]+) \/ ([\d.,]+) pts · (\d+)%$/))) return `${match[1]} / ${match[2]} Punkte · ${match[3]} %`;
    if ((match=value.match(/^([\d.,]+) Dotis Points in selected timeframe · ([\d.,]+) total · (\d+)% of goal$/))) return `${match[1]} Dotis-Punkte im ausgewählten Zeitraum · ${match[2]} insgesamt · ${match[3]} % des Ziels`;
    if ((match=value.match(/^([\d.,]+) pts raised · ([\d.,]+) participants · (\d+)% of goal$/))) return `${match[1]} Punkte gesammelt · ${match[2]} Teilnehmende · ${match[3]} % des Ziels`;
    if ((match=value.match(/^([\d.,]+) connected devices?$/))) return `${match[1]} verbundene Geräte`;
    if ((match=value.match(/^([\d.,]+) contributors$/))) return `${match[1]} Unterstützende`;
    if ((match=value.match(/^([\d.,]+) campaigns shown$/))) return `${match[1]} Kampagnen angezeigt`;
    if ((match=value.match(/^(\d+)\/5 recipients selected · equal shares at month end$/))) return `${match[1]}/5 Empfänger ausgewählt · gleiche Anteile am Monatsende`;
    if ((match=value.match(/^([\d.,]+) pts$/))) return `${match[1]} Punkte`;
    if ((match=value.match(/^Google connected · (.+)$/))) return `${dictionary['Google connected']||'Google connected'} · ${match[1]}`;
    if ((match=value.match(/^Saved preference: (.+)$/))) return `${dictionary['Saved preference']||'Saved preference'}: ${dictionary[match[1]]||match[1]}`;
    if ((match=value.match(/^No points earned by (.+)$/))) return `${dictionary['No points earned by']||'No points earned by'} ${match[1]}`;
    if ((match=value.match(/^Points in the last (.+)$/))) return `${dictionary['Points in the last']||'Points in the last'} ${match[1]}`;
    if ((match=value.match(/^Proof request submitted for (.+)$/))) return `${dictionary['Proof request submitted for']||'Proof request submitted for'} ${match[1]}`;
    if ((match=value.match(/^Open report for (.+)$/))) return `${dictionary['Open report for']||'Open report for'} ${match[1]}`;
    if ((match=value.match(/^Campaign updates for (.+)$/))) return `${dictionary['Campaign updates for']||'Campaign updates for'} ${match[1]}`;
    if ((match=value.match(/^Share (.+)$/))) return `${dictionary.Share||'Share'} ${match[1]}`;
    if ((match=value.match(/^Invite your community to support (.+)\.$/))) return `${dictionary['Invite your community to support']||'Invite your community to support'} ${match[1]}.`;
    if ((match=value.match(/^Support (.+) on Dotis\.$/))) return `Unterstütze ${match[1]} auf Dotis.`;
    if ((match=value.match(/^Choose an active verified recipient to replace (.+)\. Its existing share remains on hold until you choose\.$/))) return `${dictionary['Choose an active verified recipient to replace']||'Choose an active verified recipient to replace'} ${match[1]}. ${dictionary['Its existing share remains on hold until you choose.']||'Its existing share remains on hold until you choose.'}`;
    if ((match=value.match(/^Choose an active charity or campaign to replace (.+)\.$/))) return `${dictionary['Choose an active charity or campaign to replace']||'Choose an active charity or campaign to replace'} ${match[1]}.`;
    if ((match=value.match(/^(.+) replaced with (.+)\. Your remaining split is unchanged\.$/))) return `${match[1]} ${dictionary['replaced with']||'replaced with'} ${match[2]}. ${dictionary['Your remaining split is unchanged.']||'Your remaining split is unchanged.'}`;
    if ((match=value.match(/^(.+) added to your monthly split\.$/))) return `${match[1]} ${dictionary['added to your monthly split.']||'added to your monthly split.'}`;
    if ((match=value.match(/^(\d+) recipients? · about ([\d.,]+) pts each$/))) return `${match[1]} Empfänger · etwa ${match[2]} Punkte pro Person`;
    if ((match=value.match(/^([\d.,]+) pts this month$/))) return `${match[1]} Punkte diesen Monat`;
    if ((match=value.match(/^Estimated for (.+) · pending final record$/))) return `Voraussichtlich ${match[1]} · endgültiger Eintrag ausstehend`;
    if ((match=value.match(/^(On hold|Partly on hold|To be donated at month end) · (.+)$/))) return `${dictionary[match[1]]||match[1]} · ${match[2]}`;
    return '';
  }
  const textRecords = new WeakMap();
  const attributeRecords = new WeakMap();
  function textRecord(node) {
    const current = node.nodeValue;
    let record = textRecords.get(node);
    if (!record) {
      record = { source: current, output: null };
      textRecords.set(node, record);
    } else if (current !== record.output) {
      record.source = current;
      record.output = null;
    }
    return record;
  }
  function translateTextNode(node) {
    const record = textRecord(node);
    const output = translate(record.source);
    record.output = output;
    if (node.nodeValue !== output) node.nodeValue = output;
  }
  function attributeRecord(element, name) {
    let values = attributeRecords.get(element);
    if (!values) { values = new Map(); attributeRecords.set(element, values); }
    const current = element.getAttribute(name);
    let record = values.get(name);
    if (!record) {
      record = { source: current, output: null };
      values.set(name, record);
    } else if (current !== record.output) {
      record.source = current;
      record.output = null;
    }
    return record;
  }
  function translateAttribute(element, name) {
    const record = attributeRecord(element, name);
    const output = translate(record.source);
    record.output = output;
    if (element.getAttribute(name) !== output) element.setAttribute(name, output);
  }
  function translateTree(root=document) {
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode(node){
      const parent=node.parentElement;
      return parent && !parent.closest('script,style,textarea,[contenteditable="true"],[data-user-content]') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    }});
    const textNodes=[];while(walker.nextNode())textNodes.push(walker.currentNode);
    for(const node of textNodes) translateTextNode(node);
    const elements=root.nodeType===Node.ELEMENT_NODE?[root,...root.querySelectorAll('*')]:[...root.querySelectorAll('*')];
    for(const element of elements){
      for(const name of attrNames) if(element.hasAttribute(name)) translateAttribute(element,name);
    }
    document.documentElement.lang=getLanguage().split('-')[0];
  }
  let observer;
  function applyLanguage(){
    observer?.disconnect();
    translateTree();
    observer=new MutationObserver(records=>{
      for(const record of records){
        if(record.type==='characterData') translateTextNode(record.target);
        if(record.type==='attributes') translateAttribute(record.target,record.attributeName);
        for(const node of record.addedNodes||[]){if(node.nodeType===Node.ELEMENT_NODE)translateTree(node);else if(node.nodeType===Node.TEXT_NODE)translateTextNode(node);}
      }
    });
    observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:attrNames});
  }
  const defaultSettings={enabled:true,campaigns:true,donations:true,proof:true,digest:false};
  const zoneList=()=>{
    const zones=typeof Intl.supportedValuesOf==='function'?Intl.supportedValuesOf('timeZone'):[];
    return [...new Set(['UTC',Intl.DateTimeFormat().resolvedOptions().timeZone,...zones].filter(Boolean))].sort((a,b)=>a==='UTC'?-1:b==='UTC'?1:a.localeCompare(b));
  };
  const nativeZone=()=>Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
  function datePreview(){
    const output=document.getElementById('dateExample'),zone=document.getElementById('dateZone');if(!output||!zone)return;
    output.textContent=new Intl.DateTimeFormat(getLanguage(),{dateStyle:'full',timeStyle:'short',timeZone:zone.value||'UTC'}).format(new Date());
  }
  async function savePreference(field,value){
    if(!dotisState||dotisPanel!=='user')throw new Error('Sign in required');
    await window.dotisCall('personal',{k:field,v:value});
    dotisState.personal[field]=value;
  }
  window.saveSetting=async function(input){
    const field=input?.dataset.pref;if(!field)return;
    const old=input.checked,settings={...defaultSettings,...(dotisState?.personal?.settings||{}),[field]:old};
    input.disabled=true;
    try{await savePreference('settings',settings);const label=document.getElementById('notif-lbl');if(field==='enabled'&&label)label.textContent=translate(old?'Enabled':'Disabled');window.showToast?.(translate('Settings saved'));}
    catch(error){input.checked=!old;window.showToast?.(translate('Could not save settings. Please try again.'));console.error(error);}
    finally{input.disabled=false;}
  };
  function initSettings(){
    if(!dotisState||dotisPanel!=='user')return;
    const settings={...defaultSettings,...(dotisState.personal?.settings||{})};
    document.querySelectorAll('[data-pref]').forEach(input=>{input.checked=!!settings[input.dataset.pref];});
    const globalLabel=document.getElementById('notif-lbl');if(globalLabel)globalLabel.textContent=translate(settings.enabled?'Enabled':'Disabled');
    const locale=dotisState.personal?.locale||{language:'en-US',zone:nativeZone()};
    const languageSelect=document.getElementById('dateLocale'),zoneSelect=document.getElementById('dateZone');
    if(languageSelect){
      languageSelect.replaceChildren(...Object.entries(localeRegistry).map(([code,config])=>{const option=document.createElement('option');option.value=code;option.textContent=config.label;return option;}));
      languageSelect.value=localeRegistry[locale.language]?locale.language:defaultLanguage;
    }
    if(zoneSelect){
      const zones=zoneList();zoneSelect.replaceChildren(...zones.map(zone=>{const option=document.createElement('option');option.value=zone;option.textContent=zone.replaceAll('_',' ');return option;}));
      zoneSelect.value=zones.includes(locale.zone)?locale.zone:nativeZone();
    }
    if(languageSelect&&!languageSelect.dataset.bound){
      languageSelect.dataset.bound='true';languageSelect.addEventListener('change',()=>persistLocale(languageSelect.value,zoneSelect?.value||nativeZone()));
      zoneSelect?.addEventListener('change',()=>persistLocale(languageSelect.value,zoneSelect.value));
      zoneSelect.dataset.bound='true';
    }
    datePreview();
    if(!dotisState.personal?.locale)void persistLocale('en-US',nativeZone(),false);
    initGoogle();
  }
  async function persistLocale(language,zone,refresh=true){
    const locale={language:localeRegistry[language]?language:defaultLanguage,zone:zone||nativeZone()};
    try{
      await savePreference('locale',locale);datePreview();applyLanguage();
      if(refresh){window.dotisHydrate?.(dotisState);window.renderAll?.();window.dispatchEvent(new Event('dotis-ready'));window.scheduleChartRender?.(window.S?._bal||0);}
      window.dispatchEvent(new CustomEvent('dotis-locale-change',{detail:locale}));
    }catch(error){
      const previous=dotisState?.personal?.locale||{language:defaultLanguage,zone:nativeZone()};
      const languageSelect=document.getElementById('dateLocale'),zoneSelect=document.getElementById('dateZone');
      if(languageSelect)languageSelect.value=localeRegistry[previous.language]?previous.language:defaultLanguage;
      if(zoneSelect&&[...zoneSelect.options].some(option=>option.value===previous.zone))zoneSelect.value=previous.zone;
      datePreview();applyLanguage();window.showToast?.(translate('Could not save settings. Please try again.'));console.error(error);
    }
  }
  function initGoogle(){
    const host=document.getElementById('googleAccount');if(!host)return;
    host.hidden=false;
    const email=dotisState?.googleEmail,client=dotisState?.googleClient;
    host.replaceChildren();
    const title=document.createElement('strong');title.textContent='Google Connect';host.append(title);
    const content=document.createElement('div');content.className='google-account-content';host.append(content);
    if(email){
      const status=document.createElement('span');status.className='google-account-email';status.textContent=`Google connected · ${email}`;
      const button=document.createElement('button');button.type='button';button.className='google-disconnect';button.textContent='Disconnect Google';
      button.addEventListener('click',async()=>{button.disabled=true;try{await window.dotisCall('google',{disconnect:true});dotisState.googleEmail=null;initGoogle();window.showToast?.(translate('Google disconnected'));}catch(error){button.disabled=false;window.showToast?.(error.message);}});
      content.append(status,button);return;
    }
    if(!client){content.textContent=translate('Google Connect is not configured yet.');return;}
    const buttonHost=document.createElement('div');buttonHost.className='google-connect-button';content.append(buttonHost);
    const connect=credential=>window.dotisCall('google',{credential}).then(result=>{dotisState.googleEmail=result.email;initGoogle();}).catch(error=>window.showToast?.(translate(error.message)||translate('Could not connect Google. Please try again.')));
    const render=()=>{if(!window.google?.accounts?.id)return;window.google.accounts.id.initialize({client_id:client,callback:result=>{if(result.credential)void connect(result.credential);}});window.google.accounts.id.renderButton(buttonHost,{theme:'outline',size:'large',shape:'pill',text:'continue_with'});};
    if(window.google?.accounts?.id)render();else{const script=document.createElement('script');script.src='https://accounts.google.com/gsi/client';script.async=true;script.defer=true;script.onload=render;script.onerror=()=>{content.textContent=translate('Could not connect Google. Please try again.');};document.head.append(script);}
  }
  window.dotisTranslate=translate;
  async function init(){
    try { await loadDictionaries(); } catch(error) { console.error('Could not load dashboard language files.',error); }
    applyLanguage();
    const ready=window.dotisSessionReady||Promise.resolve();
    ready.then(()=>{if(dotisPanel==='user'){initSettings();applyLanguage();}});
    window.addEventListener('dotis-ready',()=>{if(dotisPanel==='user'){initSettings();applyLanguage();}});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
