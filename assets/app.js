/* Al Fashion Solutions — صفحة طلب تصوير طقم (نسخة ستاتيك) */

// جسر الطلبات (Google Apps Script).
var ORDER_ENDPOINT = 'https://script.google.com/macros/s/AKfycbylo-eiIiCl825eyEeH8pUEx6WTSwHr3AvDzmMAFZXNET_qM98T-pzJ-i7kiAnLjTz_/exec';
// المؤشر على GitHub Pages: بيخلّي نشر الجسر الجديد يوصل للصفحة من غير تعديل الكود.
(function () {
    try {
        fetch('bridge.json?_t=' + Date.now(), { cache: 'no-store' })
            .then(function (r) { return r.json(); })
            .then(function (j) { if (j && j.exec && /^https:\/\/script\.google\.com\//.test(j.exec)) { ORDER_ENDPOINT = j.exec; } })
            .catch(function () {});
    } catch (e) {}
})();

// قائمة احتياطية محلية لو الإرسال مش متاح.
var CLIENTS = [
    { name: 'اسم العميل', code: '0000' }
];

var STORAGE_KEY = 'afs.client.v1';
var LRI = '\u2066';
var PDI = '\u2069';

function iso(value) { return LRI + value + PDI; }
function norm(value) { return String(value || '').trim().replace(/\s+/g, ' '); }

var MODELS = [
    { name: 'سما', img: 'assets/models/m-1.jpg' },
    { name: 'ليلى', img: 'assets/models/m-2.jpg' },
    { name: 'سوسن', img: 'assets/models/m-3.jpg' },
    { name: 'شام', img: 'assets/models/m-4.jpg' },
    { name: 'إليسا', img: 'assets/models/m-5.jpg' },
    { name: 'ميلا', img: 'assets/models/m-6.jpg' },
    { name: 'شمس', img: 'assets/models/m-7.jpg' },
    { name: 'مودة', img: 'assets/models/m-8.jpg' },
    { name: 'نجوى', img: 'assets/models/m-9.jpg' },
    { name: 'سلاف', img: 'assets/models/m-10.jpg' }
];

// صور الوضعيات: جاهزة للتفعيل بكلمة واحدة. سيبها null لحد ما تتقال.
var POSE_IMAGES = null; // مثال: { 1: 'assets/poses/p-1.jpg', 2: 'assets/poses/p-2.jpg' }
var POSES = [
    { n: 1, name: 'وقفة واثقة متباعدة القدمين' },
    { n: 2, name: 'قرفصاء رياضية ستريت ستايل' },
    { n: 3, name: 'مشية ديناميكية في المنتصف' },
    { n: 4, name: 'التفاتة 45 درجة للخلف' },
    { n: 5, name: 'جلوس منخفض على الأرض' },
    { n: 6, name: 'حركة قفزة خفيفة مرحة' },
    { n: 7, name: 'استناد على الجدار' },
    { n: 8, name: 'ركوع رياضي على ركبة واحدة' },
    { n: 9, name: 'مشية قطرية للخلف' },
    { n: 10, name: 'دوران مرح مع حركة الشعر' },
    { n: 11, name: 'جلوس على المقعد الخشبي' },
    { n: 12, name: 'وقفة عصرية مع يد تعدّل الشعر' }
];

var state = {
    sizes: '',
    mode: 'single',
    count: '4',
    location: 'رقم واحد',
    locationSub: 'استوديو الجبس',
    template: 'بوستر رقم واحد',
    templateFull: 'بوستر رقم واحد (A4)',
    girl: 'ليلى',
    girls: [],
    pose: '',
    pose2: ''
};

var el = function (id) { return document.getElementById(id); };

var clientName = '';
var clientCode = '';
var orderId = '';
var sending = false;
var requests = [];
var helpList = [];
var currentTab = 'orders';
var refreshing = false;

var MAX_PHOTOS = 6;                     // زي لوحة الإنتاج
var SHOT_EDGE = 1600;                   // أقصى عرض للقطة قبل الإرسال
var SHOT_QUALITY = 0.82;
var SHOT_MAX_BYTES = 8 * 1024 * 1024;   // أقصى حجم للقطة الواحدة
var TOTAL_MAX_BYTES = 12 * 1024 * 1024; // أقصى مجموع للصور في الطلب
var SHRINK_STEPS = [{ edge: 1200, quality: 0.75 }, { edge: 1000, quality: 0.7 }];
var photos = [];

function charsToBytes(chars) { return Math.round(chars * 0.75); }
function shotBytes(dataUrl) { return charsToBytes(dataUrl.length); }

function newId() {
    try {
        if (window.crypto && window.crypto.randomUUID) { return window.crypto.randomUUID(); }
    } catch (e) {}
    return 'ord-' + Date.now() + '-' + Math.random().toString(16).slice(2, 10);
}

function setStatus(text, kind) {
    var box = el('send-status');
    if (!text) { box.hidden = true; box.textContent = ''; box.className = 'status'; return; }
    box.hidden = false;
    box.textContent = text;
    box.className = 'status ' + (kind || 'wait');
}

function errorText(json) {
    var raw = json && (json.error || json.status || json.message || '');
    return String(raw).toLowerCase();
}

function isAuthError(text) {
    return text.indexOf('auth') !== -1 || text.indexOf('code') !== -1 || text.indexOf('wrong') !== -1;
}

function isOutOfBalance(text, json) {
    return text.indexOf('balance') !== -1 || text.indexOf('quota') !== -1 || json.remaining === 0;
}

function setChipGroup(container, isOn) {
    Array.prototype.forEach.call(container.querySelectorAll('.chip'), function (chip) {
        chip.classList.toggle('on', isOn(chip));
        chip.setAttribute('aria-pressed', isOn(chip) ? 'true' : 'false');
    });
}

function renderChips() {
    setChipGroup(el('mode-chips'), function (chip) { return chip.dataset.mode === state.mode; });
    setChipGroup(el('count-chips'), function (chip) { return chip.dataset.count === state.count; });
    setChipGroup(el('loc-chips'), function (chip) { return chip.dataset.loc === state.location; });
    var tplWrap = el('tpl-chips');
    if (tplWrap) {
        Array.prototype.forEach.call(tplWrap.querySelectorAll('.poster'), function (card) {
            var on = card.dataset.tpl === state.template;
            card.classList.toggle('on', on);
            var button = card.querySelector('.poster-btn');
            if (button) { button.setAttribute('aria-pressed', on ? 'true' : 'false'); }
        });
    }
    var mc = el('model-chips');
    if (mc) {
        setChipGroup(mc, function (chip) {
            if (state.mode === 'multi') { return state.girls.indexOf(chip.dataset.girl) >= 0; }
            return chip.dataset.girl === state.girl;
        });
    }
    var pc = el('pose-chips');
    if (pc) { setChipGroup(pc, function (chip) { return String(chip.dataset.pose) === String(state.pose); }); }
    var pc2 = el('pose2-chips');
    if (pc2) { setChipGroup(pc2, function (chip) { return String(chip.dataset.pose) === String(state.pose2); }); }
    var p2w = el('pose2-wrap');
    if (p2w) { p2w.hidden = poseSlots() < 2; }
    var plain = isPlainTemplate();
    ['mode-wrap', 'girl-wrap', 'shoot-wrap', 'pose-wrap'].forEach(function (id) {
        var node = el(id);
        if (node) { node.hidden = plain; }
    });
    el('count-wrap').hidden = true;
    var gc = el('girl-count');
    if (gc) {
        gc.textContent = state.mode === 'multi'
            ? ('البنات المختارة (' + groupGirls().length + '): ' + groupGirls().join('، '))
            : 'الموديل فردي — بنت واحدة.';
    }
    el('loc-sub').textContent = state.locationSub;
}

function showLogin() {
    el('login-screen').hidden = false;
    el('dash-screen').hidden = true;
    el('fact').textContent = 'طلب تصوير طقم · دخول العميل';
    el('intro').textContent = 'اكتب الكود اللي وصلك من المصور، وبعده يفتح الفورم.';
    el('client-label').textContent = '';
}

function showForm(client) {
    el('login-screen').hidden = true;
    el('dash-screen').hidden = false;
    el('fact').textContent = 'لوحة الإنتاج · طلباتي';
    el('intro').textContent = 'اختار «طلب جديد» عشان ترفع طقمك، وتابع طلباتك وصورك من «طلباتي».';
    el('client-label').textContent = client;
    renderLibraries();
    loadPoses();
    switchTab('orders');
}

function enter(name, code) {
    el('login-error').hidden = true;
    el('in-code').value = '';
    clientName = norm(name);
    clientCode = code;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ name: clientName, code: clientCode, remaining: lastRemaining })); } catch (e) {}
    showForm(clientName);
}

var lastRemaining = null;
function persistSession() {
    if (!clientCode) { return; }
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ name: clientName, code: clientCode, remaining: lastRemaining }));
    } catch (e) {}
}

function setRemaining(value) {
    var badge = el('remaining');
    if (typeof value !== 'number') { badge.hidden = true; return; }
    lastRemaining = value;
    badge.hidden = false;
    badge.textContent = value > 0 ? 'باقي لك ' + value : 'رصيدك خلص';
    persistSession();
}

// تحديث الرصيد من الجسر (بعد إعادة تحميل الصفحة مفيش رد login، فبنسأل stats).
function refreshRemaining() {
    if (!clientCode || !ORDER_ENDPOINT) { return; }
    fetch(ORDER_ENDPOINT + '?stats=1&client_code=' + encodeURIComponent(clientCode) + '&_t=' + Date.now(), { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (json) {
            if (json && json.ok && typeof json.remaining === 'number') { setRemaining(json.remaining); }
        })
        .catch(function () {});
}

function codeShapeOk(value) { return /^[A-Za-z0-9]{2,12}$/.test(String(value || '').trim()); }

function signIn() {
    var code = norm(el('in-code').value);
    if (!code) { el('login-error').hidden = false; return; }
    if (!codeShapeOk(code)) {
        el('login-error').textContent = 'الكود أرقام وحروف إنجليزي بس';
        el('login-error').hidden = false;
        return;
    }
    if (ORDER_ENDPOINT) {
        el('login-error').hidden = true;
        el('btn-login').disabled = true;
        fetch(ORDER_ENDPOINT + '?login=1&code=' + encodeURIComponent(code) + '&_t=' + Date.now(), { cache: 'no-store' })
            .then(function (response) { return response.json(); })
            .then(function (json) {
                el('btn-login').disabled = false;
                if (!json || json.ok === false) {
                    var reason = (json && json.reason) || '';
                    if (reason === 'busy') {
                        el('login-error').textContent = 'السيرفر مشغول دلوقتي — حاول بعد ' + ((json && json.retry_in) || 15) + ' ثانية.';
                        showRefresh(false);
                    } else if (reason === 'ratelimited') {
                        el('login-error').textContent = 'محاولات كتير — استنى ١٠ دقايق وجرّب تاني.';
                        showRefresh(false);
                    } else if (reason === 'locked') {
                        el('login-error').textContent = 'الكود مش مفعّل، كلّم المصور.';
                        showRefresh(false);
                    } else if (reason === 'code_format') {
                        el('login-error').textContent = 'الكود أرقام وحروف إنجليزي بس';
                        showRefresh(false);
                    } else if (reason === 'notfound') {
                        el('login-error').textContent = 'الكود اللي كتبته مش موجود — راجع الحروف والأرقام وجرّب تاني.';
                        showRefresh(true);
                    } else {
                        el('login-error').textContent = 'الكود مش مظبوط. كلّم المصور لو الكود مش معاك.';
                        showRefresh(false);
                    }
                    el('login-error').hidden = false;
                    return;
                }
                showRefresh(false);
                enter(norm(json.client || 'العميل'), code);
                setRemaining(typeof json.remaining === 'number' ? json.remaining : null);
            })
            .catch(function () {
                el('btn-login').disabled = false;
                el('login-error').textContent = 'مش قادر أدخل دلوقتي. جرّب تاني.';
                el('login-error').hidden = false;
            });
        return;
    }

    var localFallback = function () {
        var match = null;
        for (var i = 0; i < CLIENTS.length; i += 1) {
            if (norm(CLIENTS[i].name) === name && String(CLIENTS[i].code) === code) { match = CLIENTS[i]; break; }
        }
        if (match) { enter(name, code); } else { el('login-error').hidden = false; }
    };

    localFallback();
}

function showRefresh(on) {
    var btn = el('btn-refresh-clients');
    if (btn) { btn.hidden = !on; }
}

function signOut() {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
    el('in-code').value = '';
    el('login-error').hidden = false;
    el('login-error').hidden = true;
    setStatus('');
    setRemaining(null);
    orderId = '';
    clientName = '';
    clientCode = '';
    showLogin();
}

function totalPhotoChars(list) {
    return list.reduce(function (sum, shot) { return sum + shot.dataUrl.length; }, 0);
}

function compressShot(file, maxWidth, quality) {
    return new Promise(function (resolve) {
        var url = URL.createObjectURL(file);
        var image = new Image();
        image.onload = function () {
            var scale = Math.min(1, maxWidth / image.width);
            var width = Math.max(1, Math.round(image.width * scale));
            var height = Math.max(1, Math.round(image.height * scale));
            var canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            var context = canvas.getContext('2d');
            if (!context) { URL.revokeObjectURL(url); resolve({ error: 'المتصفح ما قدرش يضغط الصورة.' }); return; }
            context.drawImage(image, 0, 0, width, height);
            URL.revokeObjectURL(url);
            resolve({ dataUrl: canvas.toDataURL('image/jpeg', quality) });
        };
        image.onerror = function () {
            URL.revokeObjectURL(url);
            resolve({ error: 'المتصفح ما قدرش يقرأ الصورة دي. جرّب JPEG أو PNG.' });
        };
        image.src = url;
    });
}

function showPhotoError(text) {
    var box = el('photo-error');
    if (!text) { box.hidden = true; box.textContent = ''; return; }
    box.hidden = false;
    box.textContent = text;
}

function renderShots() {
    var wrap = el('shots');
    wrap.innerHTML = '';
    photos.forEach(function (shot, index) {
        var figure = document.createElement('figure');
        figure.className = 'shot';
        var image = document.createElement('img');
        image.src = shot.dataUrl;
        image.alt = 'لقطة ' + (index + 1);
        var caption = document.createElement('figcaption');
        caption.textContent = 'لقطة ' + (index + 1);
        var remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = 'حذف';
        remove.addEventListener('click', function () {
            photos.splice(index, 1);
            renderShots();
            showPhotoError('');
        });
        figure.appendChild(image);
        figure.appendChild(caption);
        figure.appendChild(remove);
        wrap.appendChild(figure);
    });
    el('btn-add-photo').disabled = photos.length >= MAX_PHOTOS;
}

function addPhoto(file) {
    if (!file) { return; }
    if (photos.length >= MAX_PHOTOS) { showPhotoError('الحد ' + MAX_PHOTOS + ' لقطات للطقم.'); return; }
    showPhotoError('');
    compressShot(file, SHOT_EDGE, SHOT_QUALITY).then(function (result) {
        if (result.error) { showPhotoError(result.error); return; }
        if (shotBytes(result.dataUrl) > SHOT_MAX_BYTES) {
            showPhotoError('صورة «' + (file.name || 'اللقطة') + '» أكبر من ٨ ميجا بعد الضغط. جرّب صورة أصغر.');
            return;
        }
        photos.push({ name: file.name || 'لقطة ' + (photos.length + 1), dataUrl: result.dataUrl, file: file });
        renderShots();
    });
}

// كل لقطة بتوصل ١٦٠٠px. لو المجموع عدّى ١٢ ميجا، بنضغطها أقوى بالتدريج.
function fitPhotos() {
    var chain = Promise.resolve();
    SHRINK_STEPS.forEach(function (step) {
        chain = chain.then(function () {
            if (charsToBytes(totalPhotoChars(photos)) <= TOTAL_MAX_BYTES) { return null; }
            var inner = Promise.resolve();
            photos.forEach(function (shot, index) {
                if (!shot.file) { return; }
                inner = inner.then(function () {
                    return compressShot(shot.file, step.edge, step.quality).then(function (result) {
                        if (!result.error) { photos[index] = { name: shot.name, dataUrl: result.dataUrl, file: shot.file }; }
                    });
                });
            });
            return inner.then(function () { renderShots(); });
        });
    });
    return chain.then(function () {
        renderShots();
        var heavy = null;
        photos.forEach(function (shot) {
            if (!heavy && shotBytes(shot.dataUrl) > SHOT_MAX_BYTES) { heavy = shot; }
        });
        if (heavy) {
            return { error: 'صورة «' + heavy.name + '» أكبر من ٨ ميجا. جرّب صورة أصغر.' };
        }
        if (charsToBytes(totalPhotoChars(photos)) > TOTAL_MAX_BYTES) {
            return { error: 'مجموع الصور أكبر من ١٢ ميجا. احذف لقطة أو جرّب صور أصغر.' };
        }
        return { list: photos.map(function (shot) { return { name: shot.name, dataUrl: shot.dataUrl }; }) };
    });
}

// الرفض لازم يبان قبل الإرسال: كود غلط أو رصيد خلص معناها إن الصور مش هتتحفظ.
function setDashStatus(text, kind) {
    var box = el('dash-status');
    if (!box) { return; }
    if (!text) { box.hidden = true; box.textContent = ''; box.className = 'status'; return; }
    box.hidden = false;
    box.textContent = text;
    box.className = 'status ' + (kind || 'wait');
}

function renderLibraries() {
    var mc = el('model-chips');
    if (mc && !mc.children.length) {
        MODELS.forEach(function (model) {
            var button = document.createElement('button');
            button.type = 'button';
            button.className = 'chip model';
            button.dataset.girl = model.name;
            var image = document.createElement('img');
            image.src = model.img;
            image.alt = model.name;
            image.width = 260;
            image.height = 388;
            image.loading = 'lazy';
            image.decoding = 'async';
            var label = document.createElement('span');
            label.className = 'model-name';
            label.textContent = model.name;
            button.appendChild(image);
            button.appendChild(label);
            mc.appendChild(button);
        });
    }
    var pc = el('pose-chips');
    if (pc && !pc.children.length) {
        POSES.forEach(function (pose) {
            var button = document.createElement('button');
            button.type = 'button';
            button.className = 'chip';
            button.dataset.pose = String(pose.n);
            var src = POSE_IMAGES && POSE_IMAGES[pose.n];
            if (src) {
                var image = document.createElement('img');
                image.src = src;
                image.alt = pose.name;
                image.loading = 'lazy';
                button.className = 'chip model';
                button.appendChild(image);
                var label = document.createElement('span');
                label.className = 'model-name';
                label.textContent = pose.n + '. ' + pose.name;
                button.appendChild(label);
            } else {
                button.textContent = pose.n + '. ' + pose.name;
            }
            pc.appendChild(button);
        });
    }
    renderChips();
}

var posesLoaded = false;

function isPlainTemplate() {
    // «بوستر صورة واحدة» = الطقم لوحده على أبيض: من غير بنت ولا لوكيشن ولا وضعية.
    return state.templateFull === 'بوستر صورة واحدة (A4)';
}

function groupGirls() {
    var list = state.girls.slice();
    if (list.length < 2) {
        var names = MODELS.map(function (m) { return m.name; });
        for (var i = 0; i < names.length && list.length < 2; i++) {
            if (list.indexOf(names[i]) < 0) { list.push(names[i]); }
        }
    }
    return list.slice(0, 6);
}

function poseSlots() {
    // البوسترات اتلغت: النتيجة صورة واحدة كاملة حسب الوصف، فالوضعية واحدة بس.
    return 1;
}

// صور الوضعيات بتتحمّل واحدة ورا التانية — الجسر ما بيحبّش الطلبات المتوازية.
function loadPoseImages(queue, tries) {
    tries = tries || 0;
    if (!queue.length) { return; }
    var item = queue[0];
    fetch(ORDER_ENDPOINT + '?pose=' + encodeURIComponent(item.code) + '&client_code=' + encodeURIComponent(clientCode) + '&_t=' + Date.now(), { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (res) {
            if (res && res.dataUrl) { item.img.src = res.dataUrl; }
            loadPoseImages(queue.slice(1), 0);
        })
        .catch(function () {
            if (tries < 2) {
                setTimeout(function () { loadPoseImages(queue, tries + 1); }, 1500);
            } else {
                loadPoseImages(queue.slice(1), 0);
            }
        });
}

function loadPoses(tries) {
    tries = tries || 0;
    if (!clientCode || posesLoaded || !ORDER_ENDPOINT) { return; }
    posesLoaded = true;
    fetch(ORDER_ENDPOINT + '?poses=1&client_code=' + encodeURIComponent(clientCode) + '&_t=' + Date.now(), { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (json) {
            if (!json || json.ok === false || !json.poses || !json.poses.length) {
                posesLoaded = false;
                if (tries < 2) { setTimeout(function () { loadPoses(tries + 1); }, 2000); }
                return;
            }
            var pc = el('pose-chips');
            var pc2 = el('pose2-chips');
            pc.innerHTML = '';
            if (pc2) { pc2.innerHTML = ''; }
            var queue = [];
            json.poses.forEach(function (item) {
                var n = item.n || item.code;
                var button = document.createElement('button');
                button.type = 'button';
                button.className = 'chip model';
                button.dataset.pose = String(n);
                var image = document.createElement('img');
                image.alt = 'وضعية ' + n;
                image.decoding = 'async';
                if (item.dataUrl) { image.src = item.dataUrl; }
                var label = document.createElement('span');
                label.className = 'model-name';
                var pose = POSES.filter(function (p) { return String(p.n) === String(n); })[0];
                label.textContent = pose ? (pose.n + '. ' + pose.name) : ('وضعية ' + n);
                button.appendChild(image);
                button.appendChild(label);
                pc.appendChild(button);
                if (pc2) {
                    var b2 = button.cloneNode(true);
                    pc2.appendChild(b2);
                }
            });
            if (!state.pose) { state.pose = String(json.poses[0].n || json.poses[0].code); }
            renderChips();
        })
        .catch(function () {
            posesLoaded = false;
            if (tries < 2) { setTimeout(function () { loadPoses(tries + 1); }, 2000); }
        });
}

function switchTab(name) {
    currentTab = name;
    Array.prototype.forEach.call(el('dash-tabs').querySelectorAll('.tab'), function (tab) {
        tab.classList.toggle('on', tab.dataset.tab === name);
    });
    el('pane-orders').hidden = name !== 'orders';
    el('pane-new').hidden = name !== 'new';
    el('pane-terms').hidden = name !== 'terms';
    if (name === 'orders') { loadRequests(); }
}

function statusLabel(value) {
    var v = String(value || '').toLowerCase();
    if (v === 'preview' || v === 'ready' || v === 'جاهز') { return ['جاهز للمعاينة', 'st-ready']; }
    if (v === 'delivered' || v === 'مُسلَّم') { return ['مُسلَّم', 'st-ok']; }
    if (v === 'approved' || v === 'معتمد') { return ['معتمد ومُرسل', 'st-ok']; }
    if (v === 'needs_edit' || v === 'تعديل') { return ['محتاج تعديل', 'st-bad']; }
    return ['قيد التنفيذ', 'st-wait'];
}

function loadRequests() {
    if (!clientCode || refreshing || !ORDER_ENDPOINT) { return Promise.resolve(); }
    refreshing = true;
    return fetch(ORDER_ENDPOINT + '?requests=1&client_code=' + encodeURIComponent(clientCode) + '&_t=' + Date.now(), { cache: 'no-store' })
        .then(function (response) { return response.json(); })
        .then(function (json) {
            refreshing = false;
            if (!json || json.ok === false) {
                if (json && json.reason === 'ratelimited') {
                    signOut();
                    el('login-error').textContent = 'محاولات كتير — استنى ١٠ دقايق وجرّب تاني.';
                    el('login-error').hidden = false;
                    return;
                }
                if (json && json.reason === 'locked') {
                    signOut();
                    el('login-error').textContent = 'الكود مش مفعّل، كلّم المصور.';
                    el('login-error').hidden = false;
                    return;
                }
                renderRequests([]);
                return;
            }
            loadHelp().then(function () { renderRequests(json.requests || []); syncCountdown(json.requests || []); });
        })
        .catch(function () { refreshing = false; });
}

var CRC_TABLE = null;
function crcTable() {
    if (CRC_TABLE) { return CRC_TABLE; }
    var t = [];
    for (var n = 0; n < 256; n += 1) {
        var c = n;
        for (var k = 0; k < 8; k += 1) { c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); }
        t[n] = c >>> 0;
    }
    CRC_TABLE = t;
    return t;
}

function crc32(bytes) {
    var t = crcTable();
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i += 1) { c = t[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8); }
    return (c ^ 0xFFFFFFFF) >>> 0;
}

function zipStore(files) {
    var parts = [];
    var central = [];
    var offset = 0;
    files.forEach(function (f) {
        var nameBytes = new TextEncoder().encode(f.name);
        var crc = crc32(f.bytes);
        var size = f.bytes.length;
        var lh = new DataView(new ArrayBuffer(30));
        lh.setUint32(0, 0x04034b50, true);
        lh.setUint16(4, 20, true);
        lh.setUint16(6, 0x0800, true);
        lh.setUint16(8, 0, true);
        lh.setUint32(14, crc, true);
        lh.setUint32(18, size, true);
        lh.setUint32(22, size, true);
        lh.setUint16(26, nameBytes.length, true);
        parts.push(new Uint8Array(lh.buffer), nameBytes, f.bytes);
        var ch = new DataView(new ArrayBuffer(46));
        ch.setUint32(0, 0x02014b50, true);
        ch.setUint16(4, 20, true);
        ch.setUint16(6, 20, true);
        ch.setUint16(8, 0x0800, true);
        ch.setUint32(16, crc, true);
        ch.setUint32(20, size, true);
        ch.setUint32(24, size, true);
        ch.setUint16(28, nameBytes.length, true);
        ch.setUint32(42, offset, true);
        central.push(new Uint8Array(ch.buffer), nameBytes);
        offset += 30 + nameBytes.length + size;
    });
    var centralSize = central.reduce(function (a, b) { return a + b.length; }, 0);
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true);
    end.setUint16(10, files.length, true);
    end.setUint32(12, centralSize, true);
    end.setUint32(16, offset, true);
    return new Blob(parts.concat(central, [new Uint8Array(end.buffer)]), { type: 'application/zip' });
}

var EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
var lastKnownEmail = '';

function clientEmailKey() { return 'afs_email::' + (clientCode || ''); }

function knownEmail() {
    var stored = '';
    try { stored = String(localStorage.getItem(clientEmailKey()) || '').trim().toLowerCase(); } catch (e) {}
    if (EMAIL_RE.test(stored)) { return stored; }
    var typed = norm(el('in-email') ? el('in-email').value : '').toLowerCase();
    if (EMAIL_RE.test(typed)) { return typed; }
    if (lastKnownEmail && EMAIL_RE.test(lastKnownEmail)) { return lastKnownEmail; }
    return '';
}

function rememberEmail(v) {
    var em = String(v || '').trim().toLowerCase();
    if (!EMAIL_RE.test(em)) { return ''; }
    lastKnownEmail = em;
    try { localStorage.setItem(clientEmailKey(), em); } catch (e) {}
    return em;
}

function requireEmailThen(cb) {
    var em = knownEmail();
    if (em) { cb(em); return; }
    openEmailModal(function (value) { cb(value); });
}

function openEmailModal(onOk) {
    var box = el('email-modal'), input = el('email-modal-input'), err = el('email-modal-err');
    var goBtn = el('email-modal-go'), cancelBtn = el('email-modal-cancel');
    if (!box || !input || !goBtn || !cancelBtn) { return; }
    input.value = norm(el('in-email') ? el('in-email').value : '');
    err.hidden = true;
    box.hidden = false;
    setDashStatus('محتاجين إيميلك قبل التحميل.', 'wait');
    setTimeout(function () { try { input.focus(); } catch (e) {} }, 60);
    function cleanup() {
        box.hidden = true;
        goBtn.removeEventListener('click', go);
        cancelBtn.removeEventListener('click', cancel);
        input.removeEventListener('keydown', onKey);
        box.removeEventListener('click', onBackdrop);
    }
    function go() {
        var em = rememberEmail(input.value);
        if (!em) { err.hidden = false; try { input.focus(); } catch (e) {} return; }
        cleanup();
        onOk(em);
    }
    function cancel() {
        cleanup();
        setDashStatus('التحميل ما بدأش — محتاجين إيميلك الأول عشان نوصلك بالشغل والتعديلات.', 'bad');
    }
    function onKey(ev) { if (ev.key === 'Enter') { ev.preventDefault(); go(); } }
    function onBackdrop(ev) { if (ev.target === box) { cancel(); } }
    goBtn.addEventListener('click', go);
    cancelBtn.addEventListener('click', cancel);
    input.addEventListener('keydown', onKey);
    box.addEventListener('click', onBackdrop);
}

function downloadAllApproved(list, button) {
    var ready = (list || []).filter(function (r) {
        return String(r.status || '').toLowerCase() === 'approved' && r.poster_url;
    });
    if (!ready.length) { return; }
    requireEmailThen(function (email) { downloadAllNow(ready, button, email); });
}

function downloadAllNow(ready, button, email) {
    button.disabled = true;
    setDashStatus('جاري تجهيز الصور…', 'wait');
    var out = [];
    var idx = 0;
    function next() {
        if (idx >= ready.length) {
            if (!out.length) { button.disabled = false; setDashStatus('مفيش صور جاهزة للتحميل.', 'bad'); return; }
            var blob = zipStore(out);
            saveBlob(blob, 'afs-images-' + (clientCode || 'client') + '.zip');
            setDashStatus('تم تحميل ' + out.length + ' صورة في ملف واحد.', 'good');
            button.disabled = false;
            ready.forEach(function (r) {
                fetch(ORDER_ENDPOINT, {
                    method: 'POST',
                    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                    body: JSON.stringify({ type: 'mark_downloaded', client_code: clientCode, requestId: r.requestId, email: email })
                }).catch(function () {});
            });
            refreshRemaining();
            loadRequests();
            return;
        }
        var r = ready[idx];
        idx += 1;
        fetchPosterData(r.requestId, 'dl').then(function (dataUrl) {
            if (dataUrl) {
                var blob = dataUrlToBlob(dataUrl);
                blob.arrayBuffer().then(function (buf) {
                    out.push({ name: 'image-' + r.requestId + '.jpg', bytes: new Uint8Array(buf) });
                    next();
                }).catch(function () { next(); });
            } else { next(); }
        }).catch(function () { next(); });
    }
    next();
}

// بترجّع البيانات بس — الرسم بيحصل مرة واحدة في loadRequests عشان ما يتعملش render مزدوج.
function loadHelp() {
    if (!clientCode || !ORDER_ENDPOINT) { return Promise.resolve(); }
    return fetch(ORDER_ENDPOINT + '?helplist=1&client_code=' + encodeURIComponent(clientCode) + '&_t=' + Date.now(), { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (json) { helpList = (json && json.ok && json.help) ? json.help : []; })
        .catch(function () {});
}

function sendHelp(requestId, input, button) {
    var text = norm(input.value);
    if (!text) { return; }
    button.disabled = true;
    fetch(ORDER_ENDPOINT + '?help=1&client_code=' + encodeURIComponent(clientCode) +
        '&requestId=' + encodeURIComponent(requestId) +
        '&message=' + encodeURIComponent(text) + '&_t=' + Date.now(), { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (json) {
            button.disabled = false;
            if (!json || json.ok === false) { setDashStatus('ما قدرناش نبعت الرسالة. جرّب تاني.', 'bad'); return; }
            input.value = '';
            setDashStatus('وصلت رسالتك للمصور — هيجيلك الرد هنا.', 'good');
            loadRequests();
        })
        .catch(function () { button.disabled = false; setDashStatus('ما قدرناش نبعت الرسالة. جرّب تاني.', 'bad'); });
}

function renderRequests(list) {
    requests = list || [];
    var wrap = el('req-list');
    wrap.innerHTML = '';
    el('req-empty').hidden = requests.length > 0;
    var readyList = requests.filter(function (r) {
        return String(r.status || '').toLowerCase() === 'approved' && r.poster_url && !r.email;
    });
    if (readyList.length) {
        var bar = document.createElement('div');
        bar.className = 'req-actions req-download-all';
        var allBtn = document.createElement('button');
        allBtn.className = 'btn primary small';
        allBtn.type = 'button';
        allBtn.textContent = readyList.length === 1 ? 'تحميل الكل (صورة واحدة)' : ('تحميل الكل (' + readyList.length + ' صور)');
        allBtn.addEventListener('click', function () { downloadAllApproved(requests, allBtn); });
        bar.appendChild(allBtn);
        wrap.appendChild(bar);
    }
    var prefetchedOne = false;
    requests.forEach(function (req) {
        var card = document.createElement('article');
        card.className = 'req';
        card.dataset.id = req.requestId;

        var top = document.createElement('div');
        top.className = 'req-top';
        var code = document.createElement('span');
        code.className = 'req-code';
        code.textContent = req.code ? ('طقم ' + req.code) : 'طلب بدون كود';
        var st = statusLabel(req.status);
        if (String(req.status || '').toLowerCase() === 'approved' && !req.email) { st = ['معتمد', 'st-ok']; }
        var pill = document.createElement('span');
        pill.className = 'pill ' + st[1];
        pill.textContent = st[0];
        top.appendChild(code);
        top.appendChild(pill);

        var date = document.createElement('p');
        date.className = 'req-date';
        date.textContent = req.created_at || '';

        card.appendChild(top);
        card.appendChild(date);

        var updVal = req.updated_at || '';
        if (updVal && updVal !== (req.created_at || '')) {
            var updLine = document.createElement('p');
            updLine.className = 'req-date';
            updLine.textContent = 'آخر تحديث: ' + updVal;
            card.appendChild(updLine);
        }

        var st = String(req.status || '').toLowerCase();
        var clientText = req.notes || '';
        if (clientText) {
            var desc = document.createElement('p');
            desc.className = 'req-desc';
            desc.textContent = 'الوصف: ' + clientText;
            card.appendChild(desc);
        }
        if (req.description) {
            var done = document.createElement('p');
            done.className = 'req-desc req-done';
            done.textContent = req.description;
            card.appendChild(done);
        }

        var emailStatus = String(req.email_status || '').toLowerCase();
        if (req.email) { lastKnownEmail = String(req.email).toLowerCase(); }
        var isPreview = st === 'preview' || st === 'ready';

        if (isPreview && req.poster_url) {
            var preview = document.createElement('img');
            preview.className = 'req-poster';
            preview.alt = 'معاينة البوستر';
            preview.loading = 'lazy';
            card.appendChild(preview);
            lazyPoster(preview, req.requestId);
        }

        var line = document.createElement('p');
        line.className = 'req-hint';
        if (st === 'approved') {
            if (req.poster_expired) {
                line.textContent = 'انتهت مدة الصورة.';
            } else {
                line.textContent = 'معتمد — نزّل الصورة.';
            }
        } else if (isPreview) {
            line.textContent = req.poster_expired
                ? 'انتهت مدة الصورة — كلّم المصور لو محتاجها.'
                : 'جاهز للمعاينة — راجع الصورة، واعتمدها عشان تنزّلها.';
        } else if (st === 'delivered') {
            line.textContent = 'مُسلَّم.';
        } else {
            line.textContent = 'قيد التنفيذ.';
        }
        card.appendChild(line);

        if (st === 'approved' && req.poster_expired) {
            var expNote = document.createElement('p');
            expNote.className = 'req-hint';
            expNote.textContent = 'الصورة اتشالت بعد المدة — كلّم المصور لو محتاجها.';
            card.appendChild(expNote);
        }

        if (st === 'approved' && !req.poster_expired) {
            var dlRow = document.createElement('div');
            dlRow.className = 'req-actions dl-row';
            var dlBtn = document.createElement('button');
            dlBtn.className = 'btn primary dl-big';
            dlBtn.type = 'button';
            dlBtn.textContent = 'تحميل الصورة';
            if (!prefetchedOne) { prefetchedOne = true; prefetchLatestDownload(req.requestId); }
            dlBtn.addEventListener('click', function () {
                if (dlBtn.disabled) { return; }
                requireEmailThen(function (email) {
                
                dlBtn.disabled = true;
                dlBtn.classList.add('busy');
                dlBtn.textContent = 'جاري التجهيز…';
                setDashStatus('جاري تجهيز الصورة…', 'wait');
                getDownloadBlob(req.requestId, function (ratio) {
                    if (ratio > 0.05 && ratio < 1) {
                        dlBtn.textContent = 'جاري التجهيز… ' + Math.round(ratio * 100) + '%';
                    }
                }).then(function (blob) {
                    dlBtn.classList.remove('busy');
                    dlBtn.textContent = 'تحميل الصورة';
                    if (!blob) { dlBtn.disabled = false; setDashStatus('الصورة مش متاحة للتحميل — كلّم المصور.', 'bad'); return; }
                    saveBlob(blob, 'poster-' + req.requestId + '.jpg');
                    fetch(ORDER_ENDPOINT, {
                        method: 'POST',
                        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                        body: JSON.stringify({ type: 'mark_downloaded', client_code: clientCode, requestId: req.requestId, email: email })
                    }).then(function (r) { return r.json(); })
                      .then(function (json) {
                          // الجسر بيرجّع used/charged مش remaining — بننقص فورًا وبعدها نتأكد من stats.
                          if (json && json.charged && typeof lastRemaining === 'number') {
                              setRemaining(Math.max(0, lastRemaining - 1));
                          }
                          setDashStatus('تم التحميل.', 'good');
                          refreshRemaining();
                      })
                      .catch(function () { setDashStatus('تم التحميل.', 'good'); });
                });
                            });
            });
            dlRow.appendChild(dlBtn);
            card.appendChild(dlRow);
            var dlCap = document.createElement('p');
            dlCap.className = 'caption dl-cap';
            dlCap.textContent = 'بتتشال بعد التحميل بنص ساعة.';
            card.appendChild(dlCap);
        }

        if (st === 'delivered') {
            var redoRow = document.createElement('div');
            redoRow.className = 'req-actions';
            var redoBtn = document.createElement('button');
            redoBtn.className = 'btn ghost small';
            redoBtn.type = 'button';
            redoBtn.textContent = 'أعِد التنفيذ';
            redoBtn.addEventListener('click', function () { redoRequest(req.requestId, ''); });
            redoRow.appendChild(redoBtn);
            card.appendChild(redoRow);
        }

        if (isPreview) {
            var acts = document.createElement('div');
            acts.className = 'req-actions';
            var ok = document.createElement('button');
            ok.className = 'btn primary small';
            ok.type = 'button';
            ok.textContent = 'اعتمد وأرسل';
            ok.addEventListener('click', function () { approveRequest(req.requestId, !!req.email); });
            var note = document.createElement('input');
            note.type = 'text';
            note.className = 'req-note';
            note.placeholder = 'ملاحظة التعديل (اختياري)';
            var noteHint = document.createElement('p');
            noteHint.className = 'caption';
            noteHint.textContent = 'كل ملاحظة بتتضاف للي قبلها — مش بتستبدلها.';
            var redo = document.createElement('button');
            redo.className = 'btn ghost small';
            redo.type = 'button';
            redo.textContent = 'أعِد التنفيذ';
            var ask = document.createElement('div');
            ask.className = 'req-confirm';
            ask.hidden = true;
            var askText = document.createElement('p');
            askText.className = 'req-confirm-text';
            askText.textContent = 'مفيش ملاحظة — المصور مش هيعرف يعدل إيه. تكمل من غير ملاحظة؟';
            var askRow = document.createElement('div');
            askRow.className = 'req-actions';
            var askWrite = document.createElement('button');
            askWrite.className = 'btn ghost small';
            askWrite.type = 'button';
            askWrite.textContent = 'أكتب ملاحظة';
            askWrite.addEventListener('click', function () { ask.hidden = true; note.focus(); });
            var askGo = document.createElement('button');
            askGo.className = 'btn primary small';
            askGo.type = 'button';
            askGo.textContent = 'كمّل من غير ملاحظة';
            askGo.addEventListener('click', function () { ask.hidden = true; redoRequest(req.requestId, ''); });
            askRow.appendChild(askWrite);
            askRow.appendChild(askGo);
            ask.appendChild(askText);
            ask.appendChild(askRow);
            redo.addEventListener('click', function () {
                if (!norm(note.value || '')) { ask.hidden = false; return; }
                redoRequest(req.requestId, note.value);
            });
            if (!req.poster_expired) { acts.appendChild(ok); }
            acts.appendChild(redo);
            card.appendChild(note);
            card.appendChild(noteHint);
            card.appendChild(acts);
            card.appendChild(ask);
        }

        var mine = (helpList || []).filter(function (h) { return String(h.requestId || '') === String(req.requestId); });
        if (mine.length) {
            var thread = document.createElement('div');
            thread.className = 'help-thread';
            mine.slice().reverse().forEach(function (h) {
                var q = document.createElement('p');
                q.className = 'help-msg';
                q.textContent = 'رسالتك: ' + h.message;
                thread.appendChild(q);
                if (h.reply) {
                    var a = document.createElement('p');
                    a.className = 'help-reply';
                    a.textContent = 'رد المصور: ' + h.reply;
                    thread.appendChild(a);
                } else {
                    var w = document.createElement('p');
                    w.className = 'help-wait';
                    w.textContent = 'في انتظار رد المصور…';
                    thread.appendChild(w);
                }
            });
            card.appendChild(thread);
        }

        var helpRow = document.createElement('div');
        helpRow.className = 'req-actions help-row';
        var helpBtn = document.createElement('button');
        helpBtn.className = 'btn ghost small';
        helpBtn.type = 'button';
        helpBtn.textContent = 'اطلب مساعدة المصور';
        var helpBox = document.createElement('div');
        helpBox.className = 'help-box';
        helpBox.hidden = true;
        var helpInput = document.createElement('input');
        helpInput.type = 'text';
        helpInput.className = 'req-note';
        helpInput.placeholder = 'اكتب اللي محتاجه من المصور';
        var helpSend = document.createElement('button');
        helpSend.className = 'btn primary small';
        helpSend.type = 'button';
        helpSend.textContent = 'ابعت';
        helpSend.addEventListener('click', function () { sendHelp(req.requestId, helpInput, helpSend); });
        helpBtn.addEventListener('click', function () {
            helpBox.hidden = !helpBox.hidden;
            if (!helpBox.hidden) { helpInput.focus(); }
        });
        helpBox.appendChild(helpInput);
        helpBox.appendChild(helpSend);
        helpRow.appendChild(helpBtn);
        card.appendChild(helpRow);
        card.appendChild(helpBox);

        wrap.appendChild(card);
    });
}

// كاش الصور: نفس الطلب مايتجلَبش مرتين في نفس الجلسة (المفتاح = الطلب + النوع).
var posterCache = {};
function posterCacheKey(requestId, size) { return String(requestId) + '|' + (size || 'full'); }
function posterSessionRead(key) {
    try { return window.sessionStorage.getItem('afs.poster.' + key) || ''; } catch (e) { return ''; }
}
function posterSessionWrite(key, value) {
    try { window.sessionStorage.setItem('afs.poster.' + key, value); } catch (e) {}
}
function fetchPosterData(requestId, size) {
    var key = posterCacheKey(requestId, size);
    if (posterCache[key]) { return posterCache[key]; }
    if (size === 'thumb') {
        var stored = posterSessionRead(key);
        if (stored) { posterCache[key] = Promise.resolve(stored); return posterCache[key]; }
    }
    var q = ORDER_ENDPOINT + '?posterimg=1&client_code=' + encodeURIComponent(clientCode) + '&requestId=' + encodeURIComponent(requestId);
    if (size === 'thumb') { q += '&thumb=1'; }
    if (size === 'dl') { q += '&dl=1'; }
    posterCache[key] = fetch(q + '&_t=' + Date.now(), { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (json) {
            var dataUrl = (json && json.ok && json.dataUrl) ? json.dataUrl : '';
            if (!dataUrl) { delete posterCache[key]; return ''; }
            if (size === 'thumb') { posterSessionWrite(key, dataUrl); }
            return dataUrl;
        })
        .catch(function () { delete posterCache[key]; return ''; });
    return posterCache[key];
}

// كارت المعاينة مايطلبش الصورة غير لما يبقى قريب من الشاشة.
var postersBatch = null;
var postersBatchPending = null;
function loadPostersBatch() {
    if (!clientCode || !ORDER_ENDPOINT) { return Promise.resolve({}); }
    if (postersBatch && (Date.now() - postersBatch.ts) < 60000) { return Promise.resolve(postersBatch.map); }
    if (postersBatchPending) { return postersBatchPending; }
    postersBatchPending = fetch(ORDER_ENDPOINT + '?posters=1&client_code=' + encodeURIComponent(clientCode) + '&_t=' + Date.now(), { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (json) {
            var map = {};
            if (json && json.ok && json.posters) {
                for (var i = 0; i < json.posters.length; i += 1) {
                    var p = json.posters[i];
                    if (p && p.requestId && p.dataUrl) { map[p.requestId] = p.dataUrl; }
                }
            }
            postersBatch = { ts: Date.now(), map: map };
            postersBatchPending = null;
            return map;
        })
        .catch(function () { postersBatchPending = null; return {}; });
    return postersBatchPending;
}

function lazyPoster(img, requestId) {
    // نداء واحد لكل الصور (?posters=1) وبعدها توزيع؛ مفيش لازي-لودنج لكل صورة.
    loadPostersBatch().then(function (map) {
        var hit = map && map[requestId];
        if (hit) { img.src = hit; return; }
        fetchPosterData(requestId, 'thumb').then(function (dataUrl) { if (dataUrl) { img.src = dataUrl; } });
    });
}

// تحميل نسخة التنزيل مع نسبة تقدّم (XHR عشان نقدر نقرا lengthComputable).
function fetchDownloadData(requestId, onProgress) {
    var key = posterCacheKey(requestId, 'dl');
    if (posterCache[key]) { return posterCache[key]; }
    posterCache[key] = new Promise(function (resolve) {
        var q = ORDER_ENDPOINT + '?posterimg=1&client_code=' + encodeURIComponent(clientCode) +
                '&requestId=' + encodeURIComponent(requestId) + '&dl=1&_t=' + Date.now();
        var xhr = new XMLHttpRequest();
        xhr.open('GET', q, true);
        xhr.onprogress = function (e) {
            if (onProgress && e.lengthComputable && e.total) { onProgress(e.loaded / e.total); }
        };
        xhr.onload = function () {
            var dataUrl = '';
            try {
                var j = JSON.parse(xhr.responseText);
                if (j && j.ok && j.dataUrl) { dataUrl = j.dataUrl; }
            } catch (err) {}
            if (!dataUrl) { delete posterCache[key]; }
            resolve(dataUrl);
        };
        xhr.onerror = function () { delete posterCache[key]; resolve(''); };
        xhr.send();
    });
    return posterCache[key];
}

// بلوب جاهز للتحميل: بعد أول نداء الملف بيتخزن في الذاكرة، فالضغطة التانية فورية.
var dlBlobCache = {};
function getDownloadBlob(requestId, onProgress) {
    if (dlBlobCache[requestId]) { return Promise.resolve(dlBlobCache[requestId]); }
    return fetchDownloadData(requestId, onProgress).then(function (dataUrl) {
        if (!dataUrl) { return null; }
        var blob = dataUrlToBlob(dataUrl);
        dlBlobCache[requestId] = blob;
        return blob;
    });
}

// تحميل مسبق في الخلفية لأحدث طلب جاهز فقط، عشان الضغطة تبقى فورية من غير ما نضرب الجسر.
function prefetchLatestDownload(requestId) {
    if (!requestId || dlBlobCache[requestId] || posterCache[posterCacheKey(requestId, 'dl')]) { return; }
    getDownloadBlob(requestId).catch(function () {});
}

function dataUrlToBlob(dataUrl) {
    var parts = String(dataUrl).split(',');
    var mime = ((parts[0] || '').match(/data:([^;]+)/) || [])[1] || 'image/jpeg';
    var bin = atob(parts[1] || '');
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i += 1) { bytes[i] = bin.charCodeAt(i); }
    return new Blob([bytes], { type: mime });
}

function approveRequest(requestId, hasEmail) {
    return fetch(ORDER_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ type: 'approve', client_code: clientCode, requestId: requestId })
    }).then(function (response) { return response.json(); })
      .then(function (json) {
          if (!json || json.ok === false) { setDashStatus('الاعتماد ما تمش. جرّب تاني.', 'bad'); return; }
          setDashStatus(hasEmail ? 'تم الاعتماد — هيتبعت على إيميلك.' : 'تم الاعتماد — تقدر تنزّل الصورة.', 'good');
          loadRequests();
      })
      .catch(function () { setDashStatus('الاعتماد ما تمش. جرّب تاني.', 'bad'); });
}

function saveBlob(blob, name) {
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = name || 'poster.jpg';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
}

function downloadPoster(url, button) {
    if (!url) { return; }
    if (button) { button.disabled = true; }
    setDashStatus('جاري تجهيز الصورة…', 'wait');
    fetch(url, { mode: 'cors', credentials: 'omit' })
        .then(function (response) {
            if (!response.ok) { throw new Error('bad'); }
            return response.blob();
        })
        .then(function (blob) {
            saveBlob(blob, 'poster.jpg');
            setDashStatus('تم التحميل.', 'good');
        })
        .catch(function () {
            window.open(url, '_blank');
            setDashStatus('لو التحميل ما بدأش، الصورة اتفتحت في تاب جديد.', 'wait');
        });
}

function redoRequest(requestId, noteText) {
    var note = norm(noteText || '');
    return fetch(ORDER_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ type: 'redo', client_code: clientCode, requestId: requestId, note: note })
    }).then(function (response) { return response.json(); })
      .then(function (json) {
          if (!json || json.ok === false) { setDashStatus('ما قدرناش نسجل طلب الإعادة. جرّب تاني.', 'bad'); return; }
          setDashStatus('تم إرسال طلب الإعادة — الطلب رجع قيد التنفيذ.', 'good');
          loadRequests();
      })
      .catch(function () { setDashStatus('ما قدرناش نسجل طلب الإعادة. جرّب تاني.', 'bad'); });
}

function requestPayload(photoList) {
    var requestId = 'req-' + Date.now();
    var sizes = norm(el('in-sizes').value);
    var email = norm(el('in-email').value).toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) { email = ''; }
    var item = {
        itemId: requestId + '-1',
        orderNumber: 1,
        code: norm(el('in-suit').value),
        sizes: sizes ? [sizes] : [],
        sizes_text: sizes,
        mode: isPlainTemplate() ? 'single' : state.mode,
        singleModel: (!isPlainTemplate() && state.mode === 'single') ? state.girl : '',
        singleColor: '',
        girls: (!isPlainTemplate() && state.mode === 'multi') ? groupGirls() : [],
        colorCount: (!isPlainTemplate() && state.mode === 'multi') ? groupGirls().length : 1,
        location: isPlainTemplate() ? '' : (state.location || 'رقم واحد'),
        template: '',
        mainPose: isPlainTemplate() ? '' : (state.pose || '1'),
        secondaryPose: poseSlots() > 1 ? (state.pose2 || '') : '',
        plainSuitOnly: isPlainTemplate(),
        groupSlots: (!isPlainTemplate() && state.mode === 'multi') ? groupGirls().map(function (g, i) { return { slot: i + 1, girl: g }; }) : [],
        backPrint: false,
        drawstring: false,
        notes: norm(el('in-details').value),
        email: email,
        withoutCodeOrSize: !sizes
    };
    return {
        type: 'execute_order',
        client_code: clientCode,
        email: email,
        requestId: requestId,
        itemId: item.itemId,
        fileUrl: window.location.origin + window.location.pathname,
        factory: { id: 'lara-kids', name: 'Lara KIDS FASHION' },
        totalItems: 1,
        items: [item],
        photos: photoList || []
    };
}

/* ===== العدّاد التنازلي بعد إرسال الطلب ===== */
var cdState = null;
function cdStop() {
    if (cdState && cdState.tick) { clearInterval(cdState.tick); }
    if (cdState && cdState.poll) { clearInterval(cdState.poll); }
    cdState = null;
}
function cdNode() {
    var n = document.getElementById('cd-bar');
    if (n) { return n; }
    var pane = el('pane-orders');
    if (!pane) { return null; }
    n = document.createElement('div');
    n.id = 'cd-bar';
    n.style.cssText = 'margin:12px 0;padding:12px 14px;border-radius:12px;background:#fff7e6;border:1px solid #f0d9a8';
    n.innerHTML = '<div id="cd-title" style="font-weight:700;margin-bottom:8px"></div>' +
                  '<div style="height:8px;background:#f0e2c4;border-radius:6px;overflow:hidden"><div id="cd-fill" style="height:8px;width:100%;background:#d9a441"></div></div>' +
                  '<div id="cd-sub" style="margin-top:8px;font-size:13px;color:#7a6a45"></div>';
    pane.insertBefore(n, pane.firstChild);
    return n;
}
function parseCairoMs(v) {
    var m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
    if (!m) { return 0; }
    return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) - 2 * 3600 * 1000;
}
function syncCountdown(list) {
    var active = null;
    var items = list || [];
    for (var i = 0; i < items.length; i++) {
        var st = String(items[i].status || '').toLowerCase();
        if (st === 'pending' || st === 'processing') { active = items[i]; break; }
    }
    if (!active) {
        cdStop();
        var n0 = document.getElementById('cd-bar');
        if (n0) { n0.hidden = true; }
        return;
    }
    var stActive = String(active.status || '').toLowerCase();
    if (cdState && cdState.id === active.requestId && cdState.status === stActive) { return; }
    var anchor = parseCairoMs(active.updated_at) || parseCairoMs(active.created_at) || Date.now();
    startCountdown(active.requestId, anchor, stActive);
}
function startCountdown(requestId, anchorMs, status) {
    cdStop();
    var n = cdNode();
    if (!n) { return; }
    n.hidden = false;
    n.style.background = '#fff7e6';
    n.style.borderColor = '#f0d9a8';
    var t0 = document.getElementById('cd-title');
    if (t0) { t0.style.color = ''; }
    var s0 = document.getElementById('cd-sub');
    if (s0) { s0.style.color = ''; }
    cdState = { id: requestId || '', status: status || 'processing', start: anchorMs || Date.now(), pollStart: Date.now(), tick: null, poll: null };
    function paint() {
        if (!cdState) { return; }
        var s = Math.floor((Date.now() - cdState.start) / 1000);
        var left = Math.max(0, 60 - s);
        var title = document.getElementById('cd-title');
        var fill = document.getElementById('cd-fill');
        var sub = document.getElementById('cd-sub');
        if (!title) { return; }
        if (cdState.status === 'pending') {
            title.textContent = 'طلبك وصل — الطابور شغال عليه';
            sub.textContent = 'هنبدأ تنفيذ صورتك حالًا، والصورة هتظهر هنا أوتوماتيك.';
            fill.style.width = '35%';
            return;
        }
        if (s >= 90) {
            title.textContent = 'محتاجة وقت أطول شوية';
            sub.textContent = 'الصورة هتظهر هنا أول ما تخلص.';
            fill.style.width = '100%';
        } else if (s >= 60) {
            title.textContent = 'جاري تنفيذ صورتك';
            sub.textContent = 'بنجهّز الصورة…';
            fill.style.width = '100%';
        } else {
            title.textContent = 'جاري تنفيذ صورتك — باقي ' + left + ' ثانية';
            sub.textContent = 'الصورة هتظهر هنا أوتوماتيك أول ما تخلص.';
            fill.style.width = Math.round((left / 60) * 100) + '%';
        }
    }
    paint();
    cdState.tick = setInterval(paint, 1000);
    cdState.poll = setInterval(function () {
        if (!cdState) { return; }
        if (!clientCode || !ORDER_ENDPOINT) { return; }
        fetch(ORDER_ENDPOINT + '?requests=1&client_code=' + encodeURIComponent(clientCode) + '&_t=' + Date.now(), { cache: 'no-store' })
            .then(function (r) { return r.json(); })
            .then(function (json) {
                if (!cdState || !json || json.ok === false) { return; }
                var list = json.requests || [];
                renderRequests(list);
                var hit = null;
                for (var i = 0; i < list.length; i++) {
                    if (list[i].requestId === cdState.id) { hit = list[i]; break; }
                }
                var st = String((hit && hit.status) || '').toLowerCase();
                var ready = !!hit && !!hit.poster_url && (st === 'preview' || st === 'ready' || st === 'approved' || st === 'delivered');
                if (ready) { cdDone(); }
            })
            .catch(function () {});
        if (cdState && (Date.now() - (cdState.pollStart || cdState.start)) > 15 * 60 * 1000) { cdStop(); }
    }, 5000);
}
function cdDone() {
    var n = document.getElementById('cd-bar');
    if (n) {
        n.style.background = '#e8f6ec';
        n.style.borderColor = '#b7e0c2';
        var t = document.getElementById('cd-title');
        var f = document.getElementById('cd-fill');
        var s = document.getElementById('cd-sub');
        if (t) { t.textContent = 'صورتك جاهزة'; }
        if (f) { f.style.width = '0%'; }
        if (s) { s.textContent = 'الصورة ظاهرة تحت — تقدر تنزّلها من هنا.'; }
    }
    if (cdState && cdState.tick) { clearInterval(cdState.tick); }
    if (cdState && cdState.poll) { clearInterval(cdState.poll); }
    cdState = null;
}

function submitRequest() {
    if (sending) { return; }
    var code = norm(el('in-suit').value);
    el('code-error').hidden = true;
    var codeNote = el('code-note');
    if (!code && codeNote && codeNote.hidden) {
        codeNote.hidden = false;
        setStatus('مفيش كود طقم — دوس إرسال تاني لو تمام كده.', 'wait');
        try { el('in-suit').focus(); } catch (e) {}
        return;
    }
    var hasDesc = !!norm(el('in-details').value);
    if (!hasDesc && !photos.length) {
        setStatus('اكتب وصف الصورة أو ارفع صور الطقم الأول.', 'bad');
        switchTab('new');
        return;
    }
    var email = norm(el('in-email').value).toLowerCase();
    var emailOk = true;
    if (email) {
        var at = email.indexOf('@');
        emailOk = !(at < 1 || email.indexOf('.', at) < at + 2 || /\s/.test(email));
    }
    // الإيميل الغلط ما بيمنعش الطلب — بيتشال من الطلب وبيتعرض تنبيه بس.
    el('email-error').hidden = emailOk;
    if (!ORDER_ENDPOINT) { setStatus('الإرسال مش متاح لسه.', 'bad'); return; }

    sending = true;
    el('btn-send').disabled = true;
    setStatus('جاري الإرسال…', 'wait');

    fitPhotos().then(function (fitted) {
        if (fitted.error) {
            sending = false;
            el('btn-send').disabled = false;
            setStatus(fitted.error, 'bad');
            return null;
        }
        var payload = requestPayload(fitted.list);
        return fetch(ORDER_ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(payload)
        }).then(function (response) { return response.json(); })
          .then(function (json) {
              sending = false;
              el('btn-send').disabled = false;
              if (!json || json.ok === false) {
                  if (json && json.reason === 'busy') {
                      setStatus('السيرفر مشغول دلوقتي — طلبك ما اتبعتش. حاول بعد ' + (json.retry_in || 15) + ' ثانية.', 'bad');
                      switchTab('new');
                      return;
                  }
                  var text = errorText(json);
                  if (isOutOfBalance(text, json)) { setStatus('رصيدك خلص — الطلب ما اتبعتش.', 'bad'); }
                  else if (isAuthError(text)) { setStatus('الكود مش مقبول دلوقتي. اطلع وادخل تاني.', 'bad'); }
                  else { setStatus('الإرسال فشل. جرّب تاني.', 'bad'); }
                  switchTab('new');
                  return;
              }
              setRemaining(typeof json.remaining === 'number' ? json.remaining : null);
              resetForm();
              switchTab('orders');
              setDashStatus('تم الإرسال — طلبك قيد التنفيذ.', 'good');
              loadRequests();
              startCountdown(json.requestId || '');
          })
          .catch(function () {
              sending = false;
              el('btn-send').disabled = false;
              setStatus('الإرسال فشل. جرّب تاني.', 'bad');
          });
    });
}

function resetForm() {
    el('in-suit').value = '';
    if (el('code-note')) { el('code-note').hidden = true; }
    el('in-details').value = '';
    el('in-contact').value = '';
    el('code-error').hidden = true;
    setStatus('');
    orderId = '';
    photos = [];
    renderShots();
    showPhotoError('');
    el('in-sizes').value = '';
    state.sizes = '';
    state.mode = 'single';
    state.count = '4';
    state.girls = [];
    state.location = 'رقم واحد';
    state.locationSub = 'استوديو الجبس';
    state.template = 'بوستر رقم واحد';
    state.templateFull = 'بوستر رقم واحد (A4)';
    renderChips();
}

el('btn-login').addEventListener('click', signIn);
if (el('btn-refresh-clients')) { el('btn-refresh-clients').addEventListener('click', signIn); }
el('in-code').addEventListener('keydown', function (event) { if (event.key === 'Enter') { signIn(); } });
el('btn-logout').addEventListener('click', signOut);
el('btn-reset').addEventListener('click', resetForm);
el('btn-send').addEventListener('click', submitRequest);
el('btn-refresh').addEventListener('click', function () { loadRequests(); });
el('dash-tabs').addEventListener('click', function (event) {
    var tab = event.target.closest('.tab');
    if (!tab) { return; }
    switchTab(tab.dataset.tab);
});
el('model-chips').addEventListener('click', function (event) {
    var chip = event.target.closest('.chip');
    if (!chip) { return; }
    var name = chip.dataset.girl;
    if (state.mode === 'multi') {
        var i = state.girls.indexOf(name);
        if (i >= 0) { state.girls.splice(i, 1); } else { state.girls.push(name); }
    } else {
        state.girl = name;
    }
    renderChips();
});
el('pose-chips').addEventListener('click', function (event) {
    var chip = event.target.closest('.chip');
    if (!chip) { return; }
    state.pose = String(chip.dataset.pose);
    renderChips();
});
el('pose2-chips').addEventListener('click', function (event) {
    var chip = event.target.closest('.chip');
    if (!chip) { return; }
    state.pose2 = String(chip.dataset.pose);
    renderChips();
});

el('mode-chips').addEventListener('click', function (event) {
    var chip = event.target.closest('.chip');
    if (!chip) { return; }
    state.mode = chip.dataset.mode;
    if (state.mode === 'multi' && !state.girls.length) { state.girls = [state.girl]; }
    renderChips();
});
el('count-chips').addEventListener('click', function (event) {
    var chip = event.target.closest('.chip');
    if (!chip) { return; }
    state.count = chip.dataset.count;
    renderChips();
});
el('loc-chips').addEventListener('click', function (event) {
    var chip = event.target.closest('.chip');
    if (!chip) { return; }
    state.location = chip.dataset.loc;
    state.locationSub = chip.dataset.sub || '';
    renderChips();
});
var tplChipsEl = el('tpl-chips');
if (tplChipsEl) { tplChipsEl.addEventListener('click', function (event) {
    var card = event.target.closest('.poster');
    if (!card) { return; }
    if (event.target.closest('.poster-zoom')) {
        var image = card.querySelector('img');
        el('poster-modal-img').src = image.src;
        el('poster-modal-img').alt = image.alt;
        el('poster-modal').hidden = false;
        return;
    }
    state.template = card.dataset.tpl;
    state.templateFull = card.dataset.full || card.dataset.tpl;
    renderChips();
}); }
if (el('poster-modal-close')) { el('poster-modal-close').addEventListener('click', function () { el('poster-modal').hidden = true; }); }
if (el('poster-modal')) { el('poster-modal').addEventListener('click', function (event) {
    if (event.target === el('poster-modal')) { el('poster-modal').hidden = true; }
}); }

el('btn-add-photo').addEventListener('click', function () { el('in-photos').click(); });
el('in-photos').addEventListener('change', function (event) {
    var picked = event.target.files ? Array.prototype.slice.call(event.target.files) : [];
    event.target.value = '';
    picked.forEach(function (file) { addPhoto(file); });
});

Array.prototype.forEach.call(document.querySelectorAll('#loc-chips img, #tpl-chips img'), function (img) {
    function failed() {
        var host = img.closest('.chip, .poster');
        if (host) { host.classList.add('img-failed'); }
    }
    if (img.complete && img.naturalWidth === 0) { failed(); }
    img.addEventListener('error', failed);
});

renderChips();
renderShots();
var saved = null;
try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (e) {}
renderLibraries();
if (saved && saved.name) {
    clientName = saved.name; clientCode = saved.code || '';
    showForm(saved.name);
    if (typeof saved.remaining === 'number') { setRemaining(saved.remaining); }
    refreshRemaining();
} else { showLogin(); }
setInterval(function () {
    if (clientCode && currentTab === 'orders') { loadRequests(); }
}, 30000);

/* ===== فحص الإصدار: يمنع كاش GitHub Pages ===== */
var PAGE_BUILD = document.documentElement.getAttribute('data-build') || '';
function afsVersionCheck() {
    if (!PAGE_BUILD) { return; }
    fetch('version.json?_t=' + Date.now(), { cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (v) {
            if (!v || !v.build || v.build === PAGE_BUILD) { return; }
            var key = 'afs.reload.' + v.build;
            try { if (sessionStorage.getItem(key)) { return; } sessionStorage.setItem(key, '1'); } catch (e) {}
            location.replace(location.pathname + '?_r=' + Date.now() + (location.hash || ''));
        })
        .catch(function () {});
}
setInterval(afsVersionCheck, 60000);
document.addEventListener('visibilitychange', function () { if (!document.hidden) { afsVersionCheck(); } });
afsVersionCheck();
