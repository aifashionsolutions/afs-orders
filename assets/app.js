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
    sizes: '',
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

var MAX_PHOTOS = 10;                    // نفس حد الجسر
var SHOT_EDGE = 1600;                   // أقصى عرض للقطة قبل الإرسال
var SHOT_QUALITY = 0.82;
var SHOT_MAX_BYTES = 8 * 1024 * 1024;   // الصورة الأكبر من كده الجسر ما بيحفظهاش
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

function checkUrl(id, code) {
    return ORDER_ENDPOINT + '?check=' + encodeURIComponent(id) + '&code=' + encodeURIComponent(code) + '&client_code=' + encodeURIComponent(clientCode || '');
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
                    el('login-error').textContent = 'الكود مش مظبوط. كلّم المصور لو الكود مش معاك.';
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
    lines.push('المقاسات: ' + (norm(el('in-sizes').value) || 'غير محدد'));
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
    compressShot(file, SHOT_EDGE, SHOT_QUALITY).then(function (result) {
        if (result.error) { showPhotoError(result.error); return; }
        if (shotBytes(result.dataUrl) > SHOT_MAX_BYTES) {
            showPhotoError('صورة «' + (file.name || 'اللقطة') + '» أكبر من ٨ ميجا بعد الضغط، والجسر مش بيحفظها. جرّب صورة أصغر.');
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
            return { error: 'صورة «' + heavy.name + '» أكبر من ٨ ميجا، والجسر مش بيحفظها. جرّب صورة أصغر.' };
        }
        if (charsToBytes(totalPhotoChars(photos)) > TOTAL_MAX_BYTES) {
            return { error: 'مجموع الصور أكبر من ١٢ ميجا. احذف لقطة أو جرّب صور أصغر.' };
        }
        return { list: photos.map(function (shot) { return { name: shot.name, dataUrl: shot.dataUrl }; }) };
    });
}

// الرفض لازم يبان قبل الإرسال: كود غلط أو رصيد خلص معناها إن الصور مش هتتحفظ.
function preflight(code) {
    return fetch(ORDER_ENDPOINT + '?login=1&code=' + encodeURIComponent(clientCode || code))
        .then(function (response) { return response.json(); })
        .then(function (json) {
            if (!json || json.ok === false) {
                return 'السيرفر مش قابض الكود ده أو الحساب موقوف. الطلب ما اتبعتش والصور ما اتحفظتش.';
            }
            if (typeof json.remaining === 'number') {
                setRemaining(json.remaining);
                if (json.remaining <= 0) { return 'رصيدك خلص. الطلب ما اتبعتش والصور ما اتحفظتش.'; }
            }
            return '';
        })
        .catch(function () { return 'مش قادر أتأكد من الكود قبل الإرسال. جرّب تاني.'; });
}

function payloadFor(code, photoList) {
    var isEdit = !!orderId;
    if (isEdit) {
        return { type: 'edit', code: code, client_code: clientCode, order_id: orderId, description: norm(el('in-details').value) };
    }
    orderId = newId();
    return {
        type: 'new',
        code: code,
        client_code: clientCode,
        sizes: norm(el('in-sizes').value) ? [norm(el('in-sizes').value)] : [],
        sizes_text: norm(el('in-sizes').value),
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

function handleCheck(json, sent) {
    sent = sent || 0;
    var saved = json && typeof json.photosSaved === 'number' ? json.photosSaved : null;
    var rest = json && typeof json.remaining === 'number' ? ' — باقي لك ' + json.remaining : '';
    var text = errorText(json);
    if (json && json.ok === false) {
        if (text.indexOf('photo') !== -1 || text.indexOf('image') !== -1) {
            setStatus('الجسر رفض الصور، والصور ما اتحفظتش. جرّب صور أصغر أو ابعت من غير صور.', 'bad');
            el('btn-retry').hidden = false;
            return;
        }
        if (json.reason === 'quota' || text.indexOf('quota') !== -1) { setStatus('رصيدك خلص. الطلب اترفض والصور ما اتحفظتش.', 'bad'); setRemaining(0); return; }
        if (isAuthError(text)) { setStatus('الكود غير معروف. الطلب اترفض والصور ما اتحفظتش.', 'bad'); return; }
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
    if (sent > 0 && saved !== null && saved < sent) {
        setStatus('اتحفظت ' + saved + ' من ' + sent + ' صورة — الطلب اتبعت' + rest, 'wait');
    } else if (sent > 0 && saved === null) {
        setStatus('الطلب اتبعت' + rest + '. السيرفر ما أكّدش حفظ الصور (' + sent + ' لقطة).', 'wait');
    } else if (sent > 0) {
        setStatus('تم الإرسال — اتحفظت ' + saved + ' صورة' + rest, 'good');
    } else if (typeof json.remaining === 'number') {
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
    if (!orderId && !norm(el('in-sizes').value)) { setStatus('اكتب المقاسات الأول — الطلب ما يتبعتش من غير مقاسات.', 'bad'); return; }
    if (!ORDER_ENDPOINT) { setStatus('الإرسال مش متاح لسه.', 'bad'); return; }

    sending = true;
    el('btn-send').disabled = true;
    el('btn-retry').hidden = true;
    setStatus('جاري الإرسال…', 'wait');

    var sentCount = 0;
    preflight(code).then(function (blocked) {
        if (blocked) {
            sending = false;
            el('btn-send').disabled = false;
            setStatus(blocked, 'bad');
            return null;
        }
        var preparing = orderId ? Promise.resolve({ list: [] }) : fitPhotos();
        return preparing.then(function (fitted) {
            if (fitted.error) {
                sending = false;
                el('btn-send').disabled = false;
                setStatus(fitted.error, 'bad');
                return null;
            }
            sentCount = fitted.list ? fitted.list.length : 0;
            var payload = payloadFor(code, fitted.list);
            // الإرسال بالـPOST بس. رد الـPOST بيقول كام صورة اتحفظت.
            return fetch(ORDER_ENDPOINT, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify(payload)
            }).then(function (response) {
                return response.json();
            }).then(function (json) {
                // رد الـPOST لازم يبان رد طلب فعلاً. لو رجع رد عام، بنتأكد من الـcheck.
                var looksLikeOrder = json && (
                    json.ok === false
                    || typeof json.found !== 'undefined'
                    || typeof json.remaining === 'number'
                    || typeof json.photosSaved === 'number'
                    || typeof json.order_id !== 'undefined'
                );
                if (!looksLikeOrder) { return verify(payload.order_id, code); }
                return json;
            }).catch(function () {
                return verify(payload.order_id, code);
            });
        });
    }).then(function (json) {
        if (!json) { return; }
        sending = false;
        el('btn-send').disabled = false;
        handleCheck(json, sentCount);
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
el('btn-build').addEventListener('click', buildOrder);
el('btn-copy').addEventListener('click', copyOrder);
el('btn-reset').addEventListener('click', resetForm);
el('btn-send').addEventListener('click', sendOrder);
el('btn-retry').addEventListener('click', sendOrder);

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
if (saved && saved.name) { clientName = saved.name; clientCode = saved.code || ''; showForm(saved.name); } else { showLogin(); }
