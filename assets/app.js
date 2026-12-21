/* Al Fashion Solutions — صفحة طلب تصوير طقم (نسخة ستاتيك) */

// جسر الطلبات (Google Apps Script).
var ORDER_ENDPOINT = 'https://script.google.com/macros/s/AKfycbx9R4dg9GNI6m1rEY0ECW-QfefCp5ji2646PtGCidfNGYYE_1KoRbOv0lHKDtGPSqTa/exec';

// قائمة احتياطية محلية لو الإرسال مش متاح.
var CLIENTS = [
    { name: 'اسم العميل', code: '0000' }
];

var STORAGE_KEY = 'afs.client.v1';
var LRI = '\u2066';
var PDI = '\u2069';

function iso(value) { return LRI + value + PDI; }
function norm(value) { return String(value || '').trim().replace(/\s+/g, ' '); }

var MODELS = ['سما', 'ليلى', 'سوسن', 'شام', 'إليسا', 'ميلا', 'شمس', 'مودة', 'نجوى', 'سلاف'];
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
    location: 'غير محدد',
    locationSub: 'اختارها المصور',
    template: 'بوستر رقم واحد',
    templateFull: 'بوستر رقم واحد (A4)',
    girl: 'ليلى',
    pose: 12
};

var el = function (id) { return document.getElementById(id); };

var clientName = '';
var clientCode = '';
var orderId = '';
var sending = false;
var requests = [];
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
    Array.prototype.forEach.call(el('tpl-chips').querySelectorAll('.poster'), function (card) {
        var on = card.dataset.tpl === state.template;
        card.classList.toggle('on', on);
        var button = card.querySelector('.poster-btn');
        if (button) { button.setAttribute('aria-pressed', on ? 'true' : 'false'); }
    });
    var mc = el('model-chips');
    if (mc) { setChipGroup(mc, function (chip) { return chip.dataset.girl === state.girl; }); }
    var pc = el('pose-chips');
    if (pc) { setChipGroup(pc, function (chip) { return Number(chip.dataset.pose) === Number(state.pose); }); }
    el('count-wrap').hidden = state.mode !== 'multi';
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
    switchTab('orders');
}

function enter(name, code) {
    el('login-error').hidden = true;
    el('in-code').value = '';
    clientName = norm(name);
    clientCode = code;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ name: clientName, code: clientCode })); } catch (e) {}
    showForm(clientName);
}

function setRemaining(value) {
    var badge = el('remaining');
    if (typeof value !== 'number') { badge.hidden = true; return; }
    badge.hidden = false;
    badge.textContent = value > 0 ? 'باقي لك ' + value : 'رصيدك خلص';
}

function signIn() {
    var code = norm(el('in-code').value);
    if (!code) { el('login-error').hidden = false; return; }
    if (ORDER_ENDPOINT) {
        el('login-error').hidden = true;
        el('btn-login').disabled = true;
        fetch(ORDER_ENDPOINT + '?login=1&code=' + encodeURIComponent(code))
            .then(function (response) { return response.json(); })
            .then(function (json) {
                el('btn-login').disabled = false;
                if (!json || json.ok === false) {
                    el('login-error').textContent = 'الكود مش مظبوط. كلّم المصور لو الكود مش معاك.';
                    el('login-error').hidden = false;
                    return;
                }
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
        MODELS.forEach(function (name) {
            var button = document.createElement('button');
            button.type = 'button';
            button.className = 'chip';
            button.dataset.girl = name;
            button.textContent = name;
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
            button.textContent = pose.n + '. ' + pose.name;
            pc.appendChild(button);
        });
    }
}

function switchTab(name) {
    currentTab = name;
    Array.prototype.forEach.call(el('dash-tabs').querySelectorAll('.tab'), function (tab) {
        tab.classList.toggle('on', tab.dataset.tab === name);
    });
    el('pane-orders').hidden = name !== 'orders';
    el('pane-new').hidden = name !== 'new';
    if (name === 'orders') { loadRequests(); }
}

function statusLabel(value) {
    var v = String(value || '').toLowerCase();
    if (v === 'ready' || v === 'جاهز') { return ['جاهز', 'st-ready']; }
    if (v === 'approved' || v === 'معتمد') { return ['معتمد', 'st-ok']; }
    if (v === 'needs_edit' || v === 'تعديل') { return ['محتاج تعديل', 'st-bad']; }
    return ['قيد التنفيذ', 'st-wait'];
}

function loadRequests() {
    if (!clientCode || refreshing || !ORDER_ENDPOINT) { return Promise.resolve(); }
    refreshing = true;
    return fetch(ORDER_ENDPOINT + '?requests=1&client_code=' + encodeURIComponent(clientCode))
        .then(function (response) { return response.json(); })
        .then(function (json) {
            refreshing = false;
            if (!json || json.ok === false) { renderRequests([]); return; }
            renderRequests(json.requests || []);
        })
        .catch(function () { refreshing = false; });
}

function renderRequests(list) {
    requests = list || [];
    var wrap = el('req-list');
    wrap.innerHTML = '';
    el('req-empty').hidden = requests.length > 0;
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
        var pill = document.createElement('span');
        pill.className = 'pill ' + st[1];
        pill.textContent = st[0];
        top.appendChild(code);
        top.appendChild(pill);

        var meta1 = document.createElement('p');
        meta1.className = 'req-meta';
        meta1.textContent = 'المقاسات: ' + (req.sizes || '—') + ' · ' +
            ((req.mode === 'group' || req.mode === 'multi') ? ('جماعي ' + (req.girls || '') + ' بنات') : 'فردي') +
            (req.model ? (' · ' + req.model) : '');

        var meta2 = document.createElement('p');
        meta2.className = 'req-meta';
        meta2.textContent = 'اللوكيشن: ' + (req.location || '—') + ' · القالب: ' + (req.template || '—') +
            (req.pose ? (' · وضعية ' + req.pose) : '') + (req.photos ? (' · ' + req.photos + ' صورة') : '');

        var date = document.createElement('p');
        date.className = 'req-date';
        date.textContent = req.created_at || '';

        card.appendChild(top);
        card.appendChild(meta1);
        card.appendChild(meta2);
        card.appendChild(date);

        if (req.poster_url) {
            var image = document.createElement('img');
            image.className = 'req-poster';
            image.loading = 'lazy';
            image.alt = 'بوستر الطقم ' + (req.code || '');
            image.src = req.poster_url;
            card.appendChild(image);

            var hint = document.createElement('p');
            hint.className = 'req-hint';
            hint.textContent = 'نزّل الصورة — بتتشال من صفحتك بعد التحميل، أو بعد ٢٤ ساعة.';
            card.appendChild(hint);

            var dl = document.createElement('div');
            dl.className = 'req-actions';
            var dlBtn = document.createElement('button');
            dlBtn.className = 'btn primary small';
            dlBtn.type = 'button';
            dlBtn.textContent = 'تحميل الصورة';
            dlBtn.addEventListener('click', function () { downloadPoster(req.requestId, dlBtn); });
            dl.appendChild(dlBtn);
            card.appendChild(dl);
        } else if (req.removed) {
            var gone = document.createElement('p');
            gone.className = 'req-hint';
            gone.textContent = 'اتشالت — كلّمنا لو محتاجها.';
            card.appendChild(gone);
        }

        if (String(req.status || '').toLowerCase() === 'ready') {
            var actions = document.createElement('div');
            actions.className = 'req-actions';
            var approve = document.createElement('button');
            approve.className = 'btn primary small';
            approve.type = 'button';
            approve.textContent = 'اعتماد';
            approve.addEventListener('click', function () { approveRequest(req.requestId); });
            actions.appendChild(approve);
            card.appendChild(actions);
        }

        wrap.appendChild(card);
    });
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

function findRequest(requestId) {
    for (var i = 0; i < requests.length; i += 1) {
        if (requests[i].requestId === requestId) { return requests[i]; }
    }
    return null;
}

function fetchPosterBlob(requestId) {
    var req = findRequest(requestId);
    if (!req || !req.poster_url) { return Promise.resolve(null); }
    return fetch(req.poster_url, { mode: 'cors', credentials: 'omit' })
        .then(function (response) {
            if (!response.ok) { return null; }
            return response.blob();
        })
        .catch(function () { return null; });
}

function saveDataUrl(dataUrl, name) {
    var parts = String(dataUrl).split(',');
    var meta = parts[0] || '';
    var mime = (meta.match(/data:([^;]+)/) || [])[1] || 'image/jpeg';
    var binary = atob(parts[1] || '');
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i += 1) { bytes[i] = binary.charCodeAt(i); }
    var blob = new Blob([bytes], { type: mime });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = name || 'poster.jpg';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
}

function downloadPoster(requestId, button) {
    if (!requestId) { return; }
    if (button) { button.disabled = true; }
    setDashStatus('جاري تجهيز الصورة…', 'wait');
    fetchPosterBlob(requestId)
        .then(function (blob) {
            if (!blob) {
                if (button) { button.disabled = false; }
                setDashStatus('التحميل ما تمش. جرّب تاني.', 'bad');
                return;
            }
            saveBlob(blob, 'poster-' + requestId + '.jpg');
            return fetch(ORDER_ENDPOINT, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({ type: 'mark_downloaded', client_code: clientCode, requestId: requestId })
            }).then(function (r) { return r.json(); })
              .then(function (res) {
                  if (!res || res.ok === false) {
                      if (button) { button.disabled = false; }
                      setDashStatus('التحميل تم، بس ما قدرناش نحدّث الصفحة. جرّب تحديث.', 'bad');
                      return;
                  }
                  setDashStatus('تم التحميل.', 'good');
                  loadRequests();
              });
        })
        .catch(function () {
            if (button) { button.disabled = false; }
            setDashStatus('التحميل ما تمش. جرّب تاني.', 'bad');
        });
}

function approveRequest(requestId) {
    return fetch(ORDER_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ type: 'approve', client_code: clientCode, requestId: requestId })
    }).then(function (response) { return response.json(); })
      .then(function (json) {
          if (!json || json.ok === false) { setDashStatus('الاعتماد ما تمش. جرّب تاني.', 'bad'); return; }
          setDashStatus('تم اعتماد الطلب.', 'good');
          loadRequests();
      })
      .catch(function () { setDashStatus('الاعتماد ما تمش. جرّب تاني.', 'bad'); });
}

function requestPayload(photoList) {
    var requestId = 'req-' + Date.now();
    var sizes = norm(el('in-sizes').value);
    var item = {
        itemId: requestId + '-1',
        orderNumber: 1,
        code: norm(el('in-suit').value),
        sizes: sizes ? [sizes] : [],
        sizes_text: sizes,
        mode: state.mode,
        singleModel: state.mode === 'single' ? state.girl : '',
        singleColor: '',
        colorCount: state.mode === 'multi' ? Number(state.count) : 1,
        location: state.location,
        template: state.templateFull,
        mainPose: Number(state.pose) || 0,
        secondaryPose: 0,
        groupSlots: [],
        backPrint: false,
        drawstring: false,
        notes: norm(el('in-details').value),
        withoutCodeOrSize: !sizes
    };
    return {
        type: 'execute_order',
        client_code: clientCode,
        requestId: requestId,
        itemId: item.itemId,
        fileUrl: window.location.origin + window.location.pathname,
        factory: { id: 'lara-kids', name: 'Lara KIDS FASHION' },
        totalItems: 1,
        items: [item],
        photos: photoList || []
    };
}

function submitRequest() {
    if (sending) { return; }
    var code = norm(el('in-suit').value);
    if (!code) {
        el('code-error').hidden = false;
        switchTab('new');
        return;
    }
    el('code-error').hidden = true;
    if (!norm(el('in-sizes').value)) {
        setStatus('اكتب المقاسات الأول — الطلب ما يتبعتش من غير مقاسات.', 'bad');
        switchTab('new');
        return;
    }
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
    state.location = 'غير محدد';
    state.locationSub = 'اختارها المصور';
    state.template = 'بوستر رقم واحد';
    state.templateFull = 'بوستر رقم واحد (A4)';
    renderChips();
}

el('btn-login').addEventListener('click', signIn);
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
    state.girl = chip.dataset.girl;
    renderChips();
});
el('pose-chips').addEventListener('click', function (event) {
    var chip = event.target.closest('.chip');
    if (!chip) { return; }
    state.pose = Number(chip.dataset.pose);
    renderChips();
});

el('mode-chips').addEventListener('click', function (event) {
    var chip = event.target.closest('.chip');
    if (!chip) { return; }
    state.mode = chip.dataset.mode;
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
el('tpl-chips').addEventListener('click', function (event) {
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
});
el('poster-modal-close').addEventListener('click', function () { el('poster-modal').hidden = true; });
el('poster-modal').addEventListener('click', function (event) {
    if (event.target === el('poster-modal')) { el('poster-modal').hidden = true; }
});

el('btn-add-photo').addEventListener('click', function () { el('in-photos').click(); });
el('in-photos').addEventListener('change', function (event) {
    var file = event.target.files && event.target.files[0];
    addPhoto(file);
    event.target.value = '';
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
if (saved && saved.name) { clientName = saved.name; clientCode = saved.code || ''; showForm(saved.name); } else { showLogin(); }
setInterval(function () {
    if (clientCode && currentTab === 'orders') { loadRequests(); }
}, 30000);
