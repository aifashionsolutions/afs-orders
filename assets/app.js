/* Al Fashion Solutions — صفحة طلب تصوير طقم (نسخة ستاتيك) */

// جسر الطلبات (Google Apps Script).
var ORDER_ENDPOINT = 'https://script.google.com/macros/s/AKfycbx9R4dg9GNI6m1rEY0ECW-QfefCp5ji2646PtGCidfNGYYE_1KoRbOv0lHKDtGPSqTa/exec';

// قائمة احتياطية بس: العملاء الحقيقيون في الشيت، والدخول بيتحقق من رد الجسر.
var CLIENTS = [
    { name: 'اسم العميل', code: '0000' }
];

var STORAGE_KEY = 'afs.client.v1';
var LRI = '\u2066';
var PDI = '\u2069';

function iso(value) { return LRI + value + PDI; }
function norm(value) { return String(value || '').trim().replace(/\s+/g, ' '); }

var state = {
    sizes: [],
    mode: 'single',
    count: '4',
    location: 'غير محدد',
    locationSub: 'اختارها المصور',
    template: 'بوستر رقم واحد',
    templateFull: 'بوستر رقم واحد (A4)'
};

var el = function (id) { return document.getElementById(id); };

var clientName = '';
var clientCode = '';
var orderId = '';
var sending = false;

var MAX_PHOTOS = 4;
var PHOTO_SOFT_CHARS = 2600000;
var PHOTO_HARD_CHARS = 6000000;
var photos = [];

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

function checkUrl(id, code) {
    return ORDER_ENDPOINT + '?check=' + encodeURIComponent(id) + '&code=' + encodeURIComponent(code);
}

function readCheck(id, code) {
    return fetch(checkUrl(id, code)).then(function (response) { return response.json(); });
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
    setChipGroup(el('size-chips'), function (chip) { return state.sizes.indexOf(chip.dataset.size) !== -1; });
    setChipGroup(el('mode-chips'), function (chip) { return chip.dataset.mode === state.mode; });
    setChipGroup(el('count-chips'), function (chip) { return chip.dataset.count === state.count; });
    setChipGroup(el('loc-chips'), function (chip) { return chip.dataset.loc === state.location; });
    Array.prototype.forEach.call(el('tpl-chips').querySelectorAll('.poster'), function (card) {
        var on = card.dataset.tpl === state.template;
        card.classList.toggle('on', on);
        var button = card.querySelector('.poster-btn');
        if (button) { button.setAttribute('aria-pressed', on ? 'true' : 'false'); }
    });
    el('count-wrap').hidden = state.mode !== 'multi';
    el('loc-sub').textContent = state.locationSub;
}

function showLogin() {
    el('login-screen').hidden = false;
    el('form-screen').hidden = true;
    el('fact').textContent = 'طلب تصوير طقم · دخول العميل';
    el('intro').textContent = 'اكتب الكود اللي وصلك من المصور، وبعده يفتح الفورم.';
    el('client-label').textContent = '';
}

function showForm(client) {
    el('login-screen').hidden = true;
    el('form-screen').hidden = false;
    el('fact').textContent = 'طلب تصوير طقم · فورم الطلب';
    el('intro').textContent = 'املأ بيانات الطقم واضغط «جهّز الطلب»، وبعدها ابعت النص اللي هيظهر لك.';
    el('client-label').textContent = client;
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
                    el('login-error').textContent = 'الكود غير معروف أو الحساب موقوف.';
                    el('login-error').hidden = false;
                    return;
                }
                enter(norm(json.client || 'العميل'), code);
                setRemaining(typeof json.remaining === 'number' ? json.remaining : null);
            })
            .catch(function () {
                el('btn-login').disabled = false;
                el('login-error').textContent = 'مش قادر أوصل للسيرفر. جرّب تاني.';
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
    el('order-wrap').hidden = true;
    setStatus('');
    setRemaining(null);
    orderId = '';
    clientName = '';
    clientCode = '';
    showLogin();
}

function buildOrder() {
    var suit = norm(el('in-suit').value);
    if (!suit) {
        el('code-error').hidden = false;
        el('order-wrap').hidden = true;
        return;
    }
    el('code-error').hidden = true;
    var lines = ['طلب تصوير طقم', ''];
    lines.push('العميل: ' + el('client-label').textContent);
    lines.push('الكود: ' + iso(suit));
    lines.push('المقاسات: ' + (state.sizes.length ? state.sizes.map(iso).join('، ') : 'غير محدد'));
    lines.push('الموديل: ' + (state.mode === 'single' ? 'فردي (بنت واحدة)' : 'جماعي (' + state.count + ' بنات)'));
    lines.push('اللوكيشن: ' + state.location + (state.locationSub ? ' (' + state.locationSub + ')' : ''));
    lines.push('شكل البوستر: ' + state.template);
    if (photos.length) { lines.push('الصور: ' + photos.length + ' لقطة'); }
    var details = norm(el('in-details').value);
    if (details) { lines.push('التفاصيل: ' + details); }
    var contact = norm(el('in-contact').value);
    if (contact) { lines.push('التواصل: ' + contact); }
    var text = lines.join('\n');
    el('order-text').textContent = text;
    el('order-wrap').hidden = false;
    el('btn-copy').textContent = 'انسخ الطلب';
    el('order-text').scrollIntoView({ behavior: 'smooth', block: 'center' });
    return text;
}

function copyOrder() {
    var text = el('order-text').textContent;
    var done = function () { el('btn-copy').textContent = 'تم النسخ'; };
    var fallback = function () {
        var area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', 'readonly');
        area.style.position = 'fixed';
        area.style.top = '-1000px';
        document.body.appendChild(area);
        area.select();
        try { document.execCommand('copy'); done(); } catch (e) {}
        document.body.removeChild(area);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(fallback);
    } else {
        fallback();
    }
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
    compressShot(file, 1400, 0.8).then(function (result) {
        if (result.error) { showPhotoError(result.error); return; }
        photos.push({ name: file.name || 'لقطة ' + (photos.length + 1), dataUrl: result.dataUrl, file: file });
        renderShots();
    });
}

// لو مجموع الصور كبير، بنضغطها أقوى (1000px) قبل الإرسال.
function fitPhotos() {
    if (totalPhotoChars(photos) <= PHOTO_SOFT_CHARS) {
        return Promise.resolve({ list: photos.map(function (shot) { return { name: shot.name, dataUrl: shot.dataUrl }; }) });
    }
    var chain = Promise.resolve();
    photos.forEach(function (shot, index) {
        if (!shot.file) { return; }
        chain = chain.then(function () {
            return compressShot(shot.file, 1000, 0.7).then(function (result) {
                if (!result.error) { photos[index] = { name: shot.name, dataUrl: result.dataUrl, file: shot.file }; }
            });
        });
    });
    return chain.then(function () {
        renderShots();
        if (totalPhotoChars(photos) > PHOTO_HARD_CHARS) {
            return { error: 'الصور كبيرة على الإرسال. احذف لقطة أو جرّب صور أصغر.' };
        }
        return { list: photos.map(function (shot) { return { name: shot.name, dataUrl: shot.dataUrl }; }) };
    });
}

function payloadFor(code, photoList) {
    var isEdit = !!orderId;
    if (isEdit) {
        return { type: 'edit', code: code, order_id: orderId, description: norm(el('in-details').value) };
    }
    orderId = newId();
    return {
        type: 'new',
        code: code,
        sizes: state.sizes.slice(),
        model: state.mode,
        girls_count: state.mode === 'multi' ? Number(state.count) : 1,
        location: state.location,
        poster: state.templateFull,
        description: norm(el('in-details').value),
        client_name: clientName,
        contact: norm(el('in-contact').value),
        photos: photoList || [],
        order_id: orderId,
        source: 'static'
    };
}

function verify(id, code, tries) {
    tries = tries || 0;
    return readCheck(id, code).then(function (json) {
        if (json && json.found === false && tries < 3) {
            return new Promise(function (resolve) { setTimeout(resolve, 1500); })
                .then(function () { return verify(id, code, tries + 1); });
        }
        return json;
    });
}

function handleCheck(json) {
    var text = errorText(json);
    if (json && json.ok === false) {
        if (text.indexOf('photo') !== -1 || text.indexOf('image') !== -1) {
            setStatus('الجسر رفض الصور — ابعت الطلب من غير صور أو جرّب صور أصغر.', 'bad');
            el('btn-retry').hidden = false;
            return;
        }
        if (isAuthError(text)) { setStatus('الكود غير معروف.', 'bad'); return; }
        if (json.reason === 'quota' || text.indexOf('quota') !== -1) { setStatus('رصيدك خلص.', 'bad'); setRemaining(0); return; }
    }
    if (json && json.found === false) {
        setStatus('ما وصلناش الطلب لسه. جرّب تحديث بعد شوية.', 'bad');
        el('btn-retry').hidden = false;
        return;
    }
    if (json && json.reason === 'quota') { setStatus('رصيدك خلص.', 'bad'); setRemaining(0); return; }
    if (json && json.ok === false) {
        if (isAuthError(text)) { setStatus('الكود غلط. كلّم المصور.', 'bad'); return; }
        if (isOutOfBalance(text, json)) { setStatus('رصيدك خلص.', 'bad'); return; }
        setStatus('الرد: ' + (json.error || json.status || 'مش واضح'), 'bad');
        el('btn-retry').hidden = false;
        return;
    }
    if (typeof json.remaining === 'number') {
        setRemaining(json.remaining);
        setStatus(json.remaining > 0 ? 'تم الإرسال — باقي لك ' + json.remaining : 'تم الإرسال — رصيدك خلص', json.remaining > 0 ? 'good' : 'bad');
    } else {
        setStatus('تم الإرسال', 'good');
    }
    el('btn-retry').hidden = true;
}

function sendOrder() {
    if (sending) { return; }
    var code = norm(el('in-suit').value);
    if (!code) {
        el('code-error').hidden = false;
        return;
    }
    el('code-error').hidden = true;
    if (!ORDER_ENDPOINT) { setStatus('الإرسال مش متاح لسه.', 'bad'); return; }

    sending = true;
    el('btn-send').disabled = true;
    el('btn-retry').hidden = true;
    setStatus('جاري الإرسال…', 'wait');

    var preparing = orderId ? Promise.resolve({ list: [] }) : fitPhotos();
    preparing.then(function (fitted) {
        if (fitted.error) {
            sending = false;
            el('btn-send').disabled = false;
            setStatus(fitted.error, 'bad');
            return null;
        }
        var payload = payloadFor(code, fitted.list);
        return fetch(ORDER_ENDPOINT, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(payload)
        }).then(function () {
            return verify(payload.order_id, code);
        });
    }).then(function (json) {
        if (!json) { return; }
        sending = false;
        el('btn-send').disabled = false;
        handleCheck(json);
    }).catch(function () {
        sending = false;
        el('btn-send').disabled = false;
        setStatus('الإرسال فشل. جرّب تاني.', 'bad');
        el('btn-retry').hidden = false;
    });
}

function resetForm() {
    el('in-suit').value = '';
    el('in-details').value = '';
    el('in-contact').value = '';
    el('code-error').hidden = true;
    el('order-wrap').hidden = true;
    setStatus('');
    orderId = '';
    photos = [];
    renderShots();
    showPhotoError('');
    state.sizes = [];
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
el('btn-build').addEventListener('click', buildOrder);
el('btn-copy').addEventListener('click', copyOrder);
el('btn-reset').addEventListener('click', resetForm);
el('btn-send').addEventListener('click', sendOrder);
el('btn-retry').addEventListener('click', sendOrder);

el('size-chips').addEventListener('click', function (event) {
    var chip = event.target.closest('.chip');
    if (!chip) { return; }
    var size = chip.dataset.size;
    var at = state.sizes.indexOf(size);
    if (at === -1) { state.sizes.push(size); } else { state.sizes.splice(at, 1); }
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

renderChips();
renderShots();
var saved = null;
try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch (e) {}
if (saved && saved.name) { clientName = saved.name; clientCode = saved.code || ''; showForm(saved.name); } else { showLogin(); }
