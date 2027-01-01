// One popup serves both fixed choices and free-text company suggestions.
const menu = document.createElement('div');
menu.id = 'choices';
menu.setAttribute('role','listbox');
let trigger;

function close() {
  if (!trigger) return;
  trigger.setAttribute('aria-expanded','false');
  trigger.removeAttribute('aria-activedescendant');
  trigger.removeAttribute('aria-controls');
  trigger = null;
  menu.remove();
}

function position() {
  if (!trigger) return;
  const rect = trigger.getBoundingClientRect();
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  const bottom = top + (viewport?.height ?? innerHeight);
  const below = bottom-rect.bottom-12;
  const above = rect.top-top-12;
  const up = below<200 && above>below;
  const width = Math.min(Math.max(rect.width,195),innerWidth-20);
  Object.assign(menu.style,{
    width:width+'px',left:Math.max(10,Math.min(rect.left,innerWidth-width-10))+'px',
    maxHeight:Math.min(290,Math.max(60,up?above:below))+'px',
    top:up?'auto':rect.bottom+5+'px',bottom:up?innerHeight-rect.top+5+'px':'auto'
  });
}
document.addEventListener('pointerdown',event=>{
  if (trigger && !trigger.contains(event.target) && !menu.contains(event.target)) close();
},true);
document.addEventListener('close',close,true);
document.addEventListener('scroll',event=>{ if (event.target!==menu) position(); },true);
window.addEventListener('resize',position);
window.visualViewport?.addEventListener('resize',position);
window.addEventListener('hashchange',close);
menu.onmousedown = event=>event.preventDefault();

export function dropdown(control,items=[],value='',input=null) {
  const editable = control.tagName==='INPUT';
  let options,visible,index;
  control.setAttribute('role','combobox');
  control.setAttribute('aria-expanded','false');
  control.setAttribute('aria-haspopup','listbox');
  if (editable) control.setAttribute('aria-autocomplete','list');
  function set(next) {
    control.value = next;
    if (input) input.value = next;
    if (!editable) control.textContent = options.find(item=>item.value===next)?.label ?? next;
  }
  function update(items,next=control.value) {
    options = items.map(item=>typeof item==='string'?{value:item,label:item}:item);
    if (!editable) set(options.some(item=>item.value===next)?next:options[0]?.value ?? '');
  }
  function highlight(next) {
    index = Math.max(0,Math.min(visible.length-1,next));
    const active = document.getElementById('choice-'+index);
    menu.querySelector('.highlight')?.classList.remove('highlight');
    active.classList.add('highlight');
    control.setAttribute('aria-activedescendant',active.id);
    if (active.offsetTop < menu.scrollTop) menu.scrollTop=active.offsetTop;
    else if (active.offsetTop+active.offsetHeight > menu.scrollTop+menu.clientHeight)
      menu.scrollTop=active.offsetTop+active.offsetHeight-menu.clientHeight;
  }
  function choose(item) {
    set(item.value);
    close();
    control.focus({preventScroll:true});
    control.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function open() {
    close();
    const query = editable ? control.value.toLowerCase() : '';
    visible = options.filter(item=>item.label.toLowerCase().includes(query));
    if (!visible.length) return;
    trigger = control;
    control.setAttribute('aria-expanded','true');
    control.setAttribute('aria-controls',menu.id);
    menu.setAttribute('aria-label',control.getAttribute('aria-label') || 'Suggestions');
    menu.replaceChildren();
    let group;
    visible.forEach((item,i)=>{
      if (item.group && item.group!==group) {
        group = item.group;
        const heading = document.createElement('small');
        heading.textContent = group;
        heading.setAttribute('role','presentation');
        menu.append(heading);
      }
      const option = document.createElement('div');
      option.id='choice-'+i;
      option.textContent=item.label;
      option.setAttribute('role','option');
      option.setAttribute('aria-selected',item.value===control.value);
      option.onclick=()=>choose(item);
      menu.append(option);
    });
    (control.closest('dialog') ?? document.body).append(menu);
    position();
    menu.scrollTop=0;
    index = visible.findIndex(item=>item.value===control.value);
    if (!editable || index>=0) highlight(index);
  }
  control.onclick=()=>{
    control.focus({preventScroll:true});
    if (trigger===control) close();
    else open();
  };
  if (editable) control.oninput=open;
  control.onblur=()=>{ if (trigger===control) close(); };
  control.onkeydown=event=>{
    const key = event.key;
    const expanded = trigger===control;
    if (key==='Tab') { close(); return; }
    if (key==='Escape' && expanded) {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (key==='ArrowDown' || key==='ArrowUp') {
      event.preventDefault();
      if (!expanded) open();
      if (trigger===control) highlight(index+(key==='ArrowDown'?1:-1));
    } else if (expanded && !editable && (key==='Home' || key==='End')) {
      event.preventDefault();
      highlight(key==='Home'?0:visible.length-1);
    } else if (key==='Enter' || (!editable && key===' ')) {
      if (editable && (!expanded || index<0)) return;
      event.preventDefault();
      if (expanded) choose(visible[index]);
      else open();
    } else if (!editable && key.length===1 && !event.ctrlKey && !event.metaKey) {
      if (!expanded) open();
      const match = visible.findIndex(item=>item.label.toLowerCase().startsWith(key.toLowerCase()));
      if (match>=0) highlight(match);
    }
  };
  update(items,value);
  return {set,update};
}
