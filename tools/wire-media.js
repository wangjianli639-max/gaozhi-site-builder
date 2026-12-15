// 把新生成的 24 张示例图接进各模板的示例数据（逐字段指定，不做全局替换）。
const fs = require('fs');
const path = require('path');
const ex = path.join(__dirname, '..', 'examples');

const M = {
  'company-about': {
    'businesses.0.image': 'media/gen-kitchen-hall.jpg',
    'businesses.1.image': 'media/gen-chef.jpg',
    'businesses.2.image': 'media/gen-granary.jpg',
    'team.0.photo': 'media/gen-chef.jpg',
    'team.1.photo': 'media/gen-coach.jpg'
  },
  'company-agency': {
    'businesses.0.image': 'media/gen-poster-wall.jpg',
    'businesses.1.image': 'media/gen-type-sheet.jpg',
    'businesses.2.image': 'media/gen-designer.jpg',
    'team.0.photo': 'media/gen-designer.jpg',
    'team.1.photo': 'media/gen-illustrator.jpg'
  },
  'company-studio': {
    'businesses.0.image': 'media/gen-bookstore.jpg',
    'businesses.1.image': 'media/gen-type-sheet.jpg',
    'businesses.2.image': 'media/gen-granary.jpg',
    'team.0.photo': 'media/gen-bookseller.jpg',
    'team.1.photo': 'media/gen-designer.jpg'
  },
  'company-team': {
    'businesses.0.image': 'media/gen-teahill.jpg',
    'businesses.1.image': 'media/gen-workshop.jpg',
    'businesses.2.image': 'media/gen-teahill.jpg',
    'team.0.photo': 'media/gen-engineer.jpg',
    'team.1.photo': 'media/gen-bookseller.jpg'
  },
  'event-invite': {
    poster: 'media/gen-granary.jpg',
    'customSections.0.image': 'media/gen-granary.jpg'
  },
  'event-poster': {
    poster: 'media/gen-dock.jpg',
    'customSections.0.image': 'media/gen-dock.jpg'
  },
  'event-poster-type': {
    poster: 'media/gen-poster-wall.jpg',
    'customSections.0.image': 'media/gen-granary.jpg'
  },
  'event-schedule': {
    poster: 'media/gen-workshop.jpg',
    'customSections.0.image': 'media/gen-workshop.jpg'
  },
  'event-speakers': {
    poster: 'media/gen-type-sheet.jpg',
    'customSections.0.image': 'media/gen-cinema.jpg'
  },
  'portfolio-cases': {
    'works.0.cover': 'media/gen-pottery-1.jpg',
    'works.1.cover': 'media/gen-type-sheet.jpg',
    'works.2.cover': 'media/gen-bookstore.jpg'
  },
  'portfolio-grid': {
    'works.0.cover': 'media/gen-poster-wall.jpg',
    'works.1.cover': 'media/gen-type-sheet.jpg',
    'works.2.cover': 'media/gen-bookstore.jpg'
  },
  'portfolio-fullscreen': {
    'works.0.cover': 'media/gen-doc-still.jpg',
    'works.1.cover': 'media/gen-cinema.jpg',
    'works.2.cover': 'media/gen-dock.jpg'
  },
  'portfolio-index': {
    'works.0.cover': 'media/gen-pottery-1.jpg',
    'works.1.cover': 'media/gen-pottery-2.jpg',
    'works.2.cover': 'media/gen-pottery-3.jpg'
  },
  'portfolio-note': {
    'works.0.cover': 'media/gen-bookstore.jpg',
    'works.1.cover': 'media/gen-type-sheet.jpg',
    'works.2.cover': 'media/gen-poster-wall.jpg'
  },
  'portfolio-type': {
    'works.0.cover': 'media/gen-type-sheet.jpg',
    'works.1.cover': 'media/gen-poster-wall.jpg',
    'works.2.cover': 'media/gen-bookstore.jpg'
  },
  'product-landing': {
    heroImage: 'media/gen-cup-trio.jpg',
    'gallery.0.src': 'media/gen-cup-trio.jpg',
    'gallery.1.src': 'media/gen-handmade-cup.jpg'
  },
  'product-showcase': {
    heroImage: 'media/gen-enamel-cup.jpg',
    'gallery.0.src': 'media/gen-enamel-cup.jpg',
    'gallery.1.src': 'media/gen-dock.jpg',
    'scenarios.0.image': 'media/gen-enamel-cup.jpg'
  },
  'product-compare': {
    heroImage: 'media/gen-cup-trio.jpg',
    'gallery.0.src': 'media/gen-cup-trio.jpg',
    'gallery.1.src': 'media/gen-pottery-2.jpg',
    'gallery.2.src': 'media/gen-handmade-cup.jpg',
    'scenarios.0.image': 'media/gen-cup-trio.jpg'
  },
  'product-story': {
    heroImage: 'media/gen-handmade-cup.jpg',
    'gallery.0.src': 'media/gen-handmade-cup.jpg',
    'gallery.1.src': 'media/gen-pottery-1.jpg',
    'gallery.2.src': 'media/gen-pottery-3.jpg',
    'gallery.3.src': 'media/gen-pottery-2.jpg',
    'scenarios.0.image': 'media/gen-pottery-1.jpg'
  },
  'profile-card': { photo: 'media/gen-illustrator.jpg' },
  'profile-landing': { photo: 'media/gen-coach.jpg' },
  'resume-broadsheet': { photo: 'media/gen-designer.jpg' },
  'resume-timeline': { photo: 'media/gen-engineer.jpg' },
  'wedding-minimal': {
    'gallery.0.src': 'media/gen-granary.jpg',
    'gallery.1.src': 'media/gen-wedding-courtyard.jpg'
  },
  'wedding-film': {
    'gallery.0.src': 'media/gen-dock.jpg',
    'gallery.1.src': 'media/gen-wedding-cinema.jpg'
  },
  'wedding-letter': {
    'gallery.0.src': 'media/gen-wedding-courtyard.jpg',
    'gallery.1.src': 'media/gen-teahill.jpg'
  },
  'wedding-story': {
    'gallery.0.src': 'media/gen-wedding-cinema.jpg',
    'gallery.1.src': 'media/gen-cinema.jpg'
  }
};

function setPath(obj, keyPath, value) {
  const parts = keyPath.split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = Array.isArray(cur) ? Number(parts[i]) : parts[i];
    if (cur[k] === undefined) return false;
    cur = cur[k];
  }
  const last = parts[parts.length - 1];
  if (cur === undefined || cur === null) return false;
  cur[Array.isArray(cur) ? Number(last) : last] = value;
  return true;
}

let touched = 0, misses = [];
for (const [id, patches] of Object.entries(M)) {
  const f = path.join(ex, id + '.json');
  if (!fs.existsSync(f)) { misses.push('缺文件 ' + id); continue; }
  const data = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const [k, v] of Object.entries(patches)) {
    if (!setPath(data, k, v)) misses.push(id + ' 无字段 ' + k);
  }
  fs.writeFileSync(f, JSON.stringify(data, null, 2) + '\n', 'utf8');
  touched++;
}
console.log('已接入 ' + touched + ' 个模板的示例数据');
if (misses.length) console.log('未命中：' + misses.join('; '));