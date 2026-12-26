(function(){
  'use strict';
  var body=document.body;
  if(!body) return;
  body.classList.add('ui-refresh');
  var header=document.querySelector('.site-header');
  var menuButton=document.querySelector('.menu-button');
  var nav=document.getElementById('main-nav');
  if(menuButton&&nav){
    menuButton.addEventListener('click',function(){
      var open=nav.classList.toggle('menu-open');
      menuButton.setAttribute('aria-expanded',open?'true':'false');
    });
    nav.querySelectorAll('a').forEach(function(link){link.addEventListener('click',function(){nav.classList.remove('menu-open');menuButton.setAttribute('aria-expanded','false');});});
    document.addEventListener('keydown',function(event){if(event.key==='Escape'){nav.classList.remove('menu-open');menuButton.setAttribute('aria-expanded','false');}});
  }
  var sections=[].slice.call(document.querySelectorAll('main section[id]'));
  var links=[].slice.call(document.querySelectorAll('#main-nav a[href^="#"]'));
  function setActive(id){links.forEach(function(link){var active=link.getAttribute('href')==='#'+id;link.classList.toggle('is-active',active);if(active) link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');});}
  if('IntersectionObserver' in window){
    var io=new IntersectionObserver(function(entries){entries.forEach(function(entry){if(entry.isIntersecting) setActive(entry.target.id);});},{rootMargin:'-28% 0px -62% 0px',threshold:0});
    sections.forEach(function(section){io.observe(section);});
    var revealObserver=new IntersectionObserver(function(entries){entries.forEach(function(entry){if(entry.isIntersecting){entry.target.classList.add('is-visible');revealObserver.unobserve(entry.target);}});},{rootMargin:'0px 0px -8% 0px',threshold:.01});
    document.querySelectorAll('.section-head,.research-item,.pub-year,.contact-grid,.biography').forEach(function(item){item.classList.add('reveal');revealObserver.observe(item);});
  }
  function onScroll(){if(header) header.classList.toggle('is-scrolled',window.scrollY>12);}
  onScroll();window.addEventListener('scroll',onScroll,{passive:true});
})();
