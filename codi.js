/* ===== CONFIGURAÇÃO DO SUPABASE ===== */
var SUPA_URL = "https://pbevykhqcruyewfovaui.supabase.co";
var SUPA_KEY = "sb_publishable_b0NJqQAgStkEfV3nFS0hhg_o2uOCQLy";
var BUCKET = "prints";
/* ===== CHAVES LIGA/DESLIGA ===== */
var TURNSTILE_SITE_KEY = "";   // captcha Cloudflare Turnstile. Vazio = desligado.
var DEFAULT_EMAIL = "chamados@gmail.com";   // conta compartilhada: o login já vem preenchido para abrir chamado sem criar conta.
var DEFAULT_PASS = "123456";                 // (ela só abre chamados; rode o supabase_compartilhada.sql para limitar e proteger)
/* ================================= */
var captchaToken = "", cfWidget = null, news = 0, rt = null, syncTimer = null;
/* identificação do computador/navegador: usada para limitar chamados por hora */
var DEVICE_ID = "";
try { DEVICE_ID = localStorage.getItem("chamados_device") || ""; if (!DEVICE_ID) { DEVICE_ID = uuid(); localStorage.setItem("chamados_device", DEVICE_ID); } }
catch (e) { DEVICE_ID = "tmp-" + uuid(); }
var recoveryMode = false;
var rowLimit = 10;
var loginNote = "";
/* ==================================== */

var sb = supabase.createClient(SUPA_URL, SUPA_KEY);
var CL = ["Resolvido", "Fechado"], pend = [], closing = null, sess = null, booted = false, loaded = false, busy = false, loginMode = "in", role = "usuario", sent = 0;
var ST = ["Aberto", "Em andamento", "Aguardando", "Resolvido", "Fechado"], PR = ["Baixa", "Média", "Alta", "Urgente"], CAT = ["Hardware", "Software", "Rede", "Impressora", "E-mail", "Acesso/Senha", "Outro"];
var S = { users: [], tickets: [], emails: [], author: "" }, view = "tickets", sel = null, form = null, f = { q: "", st: "" }, uf = { q: "", sort: "nome_asc" };
var existingSignupEmail = "", askUpdatePass = false, showUpdatePassForm = false;
var uPrintData = "";
var localValidatedAt = 0;
var urlCache = {}, lastKey = "", dropDraft = false, reloadSeq = 0;
try { S.author = localStorage.getItem("chamados_autor") || ""; } catch (e) { }

var sk = function (s) { return "s-" + s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s.*/, ""); };
function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
        return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
}
function normEmail(v) { return String(v || "").trim().toLowerCase(); }
function dt(t) { return new Date(t).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }); }
function uuid() { return window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === "x" ? r : r & 3 | 8).toString(16); }); }
function iso(ms) { return new Date(ms).toISOString(); }
function user(id) { return S.users.find(function (u) { return u.id === id; }); }
function tk(id) { return S.tickets.find(function (t) { return t.id === id; }); }
function pad(n) { return "#" + String(n || 0).padStart(4, "0"); }
function pill(s) { return '<span class="pill" style="color:var(--' + esc(sk(String(s || ""))) + ')">' + esc(s) + '</span>'; }
function opts(a, v) { return a.map(function (x) { return '<option' + (x === v ? " selected" : "") + '>' + esc(x) + '</option>'; }).join(""); }
function $(i) { return document.getElementById(i); }
function lv(ms) { var d = new Date(ms); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); }
function fromLv(s) { var d = new Date(s); return isNaN(d) ? Date.now() : d.getTime(); }
function dur(a, b) { var m = Math.max(0, Math.round((b - a) / 6e4)), d = Math.floor(m / 1440), h = Math.floor(m % 1440 / 60); m = m % 60; return (d ? d + "d " : "") + (h ? h + "h " : "") + m + "min"; }
function authMsg(m) {
    m = String(m || "");
    if (/not confirmed/i.test(m)) return "E-mail ainda não confirmado. Confirme pelo link enviado ao seu e-mail (veja também o spam) ou peça ao administrador para liberar a conta.";
    if (/invalid login/i.test(m)) return "E-mail ou senha incorretos.";
    if (/already registered|already been registered|user already exists/i.test(m)) return "Este e-mail já está cadastrado.";
    if (/rate limit|too many/i.test(m)) return "Muitas tentativas. Aguarde alguns minutos e tente de novo.";
    if (/password.*(least|short|weak)/i.test(m)) return "Senha muito fraca ou curta (mínimo 6 caracteres).";
    if (/different from the old password/i.test(m)) return "A nova senha precisa ser diferente da senha antiga.";
    if (/captcha/i.test(m)) return "Falha na verificação de segurança. Tente novamente.";
    return m;
}
function setWarn(m) { var w = $("warn"); w.textContent = m ? "⚠️ " + m : ""; w.hidden = !m; }

/* ----- prints ----- */
function pack(file, cb) {
    var r = new FileReader();
    r.onload = function () {
        var im = new Image();
        im.onload = function () {
            var s = Math.min(1, 1280 / Math.max(im.width, im.height)), c = document.createElement("canvas");
            c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
            c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
            cb(c.toDataURL("image/jpeg", .7));
        };
        im.src = r.result;
    };
    r.readAsDataURL(file);
}
function addImg(file) { pack(file, function (d) { pend.push(d); pvRender(); }); }
function pvHtml() { return pend.map(function (d, i) { return '<span class="pvi"><img class="th" src="' + d + '" alt="print"><button class="g" data-a="rmimg" data-v="' + i + '">✕ remover</button></span>'; }).join(""); }
function pvRender() { var p = $("pv"); if (p) p.innerHTML = pvHtml(); }
function attachBox() { return '<div style="margin-top:8px"><label class="g" style="display:inline-block;cursor:pointer;font-size:14px;color:var(--acc);padding:7px 12px;border:1px solid var(--bd);border-radius:6px">📎 Anexar print<input type="file" id="fi" accept="image/*" multiple hidden></label> <small style="color:var(--mut)">ou cole com Ctrl+V</small><div id="pv" class="imgs">' + pvHtml() + '</div></div>'; }
function imgsHtml(a) { return a && a.length ? '<div class="imgs">' + a.map(function (d) { return '<img class="th" src="' + d + '" alt="print">'; }).join("") + '</div>' : ""; }

function setUPrint(dataUrl) {
    uPrintData = dataUrl || "";
    var box = $("uprint_box");
    var img = $("uprint_prev");
    if (box && img) {
        if (uPrintData) {
            img.src = uPrintData;
            box.style.display = "block";
        } else {
            img.removeAttribute("src");
            box.style.display = "none";
        }
    }
}
function handleUserPrintFile(file) {
    if (!file || !file.type || file.type.indexOf("image/") !== 0) return;
    pack(file, function (compressedDataUrl) {
        if (form && form.u) form.clearPrint = false;
        setUPrint(compressedDataUrl);
    });
}

/* ----- acesso ao banco ----- */
function chk(r) { if (r.error) throw r.error; return r.data; }
async function fetchAll(tb, cols) {
    var out = [], i = 0, selCols = cols || "*";
    for (; ;) {
        var r = await sb.from(tb).select(selCols).order("id").range(i, i + 999);
        var d = chk(r) || [];
        out = out.concat(d);
        if (d.length < 1000) return out;
        i += 1000;
    }
}

var COLS_CHAMADOS = "id,num,titulo,descricao,usuario_id,categoria,prioridade,status,tecnico,inicio,termino,criado_em,atualizado_em,solicitante_nome,solicitante_pc,solicitante_dep,aberto_por,ip_origem,dispositivo";
var COLS_OBS = "id,chamado_id,criado_em,texto,autor,sistema,publica";
var COLS_USERS = "id,ordem_cadastro,nome,pc,usuario_login,senha_id,email_usuario,email_senha_id,memoria,processador,departamento,acesso_remoto,print_caminho";
var COLS_ANEXOS = "id,observacao_id,caminho";
var COLS_PERFIS = "id,email,nome,papel,ativo";

async function reload() {
    var seq = ++reloadSeq;
    var pf = await sb.from("perfis").select("papel,ativo").eq("id", sess.user.id).maybeSingle();
    if (pf.error) throw pf.error;
    if (pf.data && pf.data.ativo === false) {
        sess = null; booted = false; loaded = false;
        loginNote = "Esta conta está inativa. Fale com o administrador.";
        try { await sb.auth.signOut({ scope: "local" }); } catch (e) { }
        throw new Error("Esta conta está inativa. Fale com o administrador.");
    }
    role = (pf.data && pf.data.papel) || "usuario";
    var adm = role === "admin";
    var batch = adm
        ? await Promise.all([
            fetchAll("usuarios", COLS_USERS),
            fetchAll("chamados", COLS_CHAMADOS),
            fetchAll("observacoes", COLS_OBS),
            fetchAll("anexos", COLS_ANEXOS),
            fetchAll("perfis", COLS_PERFIS)
        ])
        : await Promise.all([
            Promise.resolve([]),
            fetchAll("chamados", COLS_CHAMADOS),
            fetchAll("observacoes", COLS_OBS),
            Promise.resolve([]),
            Promise.resolve([])
        ]);
    var us = batch[0], cs = batch[1], ob = batch[2], an = batch[3], pl = batch[4];

    var paths = an.map(function (a) { return a.caminho; });
    us.forEach(function (u) { if (u.print_caminho) paths.push(u.print_caminho); });
    var urls = {};
    var nowUrl = Date.now();
    var missing = paths.filter(function (p) {
        var c = urlCache[p];
        if (c && c.exp > nowUrl) { urls[p] = c.url; return false; }
        return true;
    });
    if (missing.length) {
        var r = await sb.storage.from(BUCKET).createSignedUrls(missing, 3600);
        if (r.error) throw r.error;
        (r.data || []).forEach(function (x) {
            if (x.signedUrl) { urls[x.path] = x.signedUrl; urlCache[x.path] = { url: x.signedUrl, exp: nowUrl + 3000000 }; }
        });
    }
    if (seq !== reloadSeq || !sess) return; // chegou atrasado: já existe uma leitura mais nova (ou saiu da conta)
    var byObs = {};
    an.forEach(function (a) { if (urls[a.caminho]) (byObs[a.observacao_id] = byObs[a.observacao_id] || []).push(urls[a.caminho]); });
    var T = {};
    var tickets = cs.map(function (c) {
        var parsedCreated = Date.parse(c.criado_em), parsedStart = c.inicio ? Date.parse(c.inicio) : null;
        var effectiveStart = (CL.indexOf(c.status) < 0 && parsedStart === parsedCreated) ? null : parsedStart;
        var t = { id: c.id, num: c.num, title: c.titulo, desc: c.descricao || "", userId: c.usuario_id, cat: c.categoria, prio: c.prioridade, status: c.status, tech: c.tecnico || "", start: effectiveStart, end: c.termino ? Date.parse(c.termino) : null, created: parsedCreated, updated: Date.parse(c.atualizado_em), sNome: c.solicitante_nome || "", sPc: c.solicitante_pc || "", sDep: c.solicitante_dep || "", owner: c.aberto_por || "", ipOrigem: c.ip_origem || "", disp: c.dispositivo || "", notes: [], _q: [] };
        T[c.id] = t; return t;
    });
    ob.forEach(function (o) { var t = T[o.chamado_id]; if (t) t.notes.push({ id: o.id, t: Date.parse(o.criado_em), text: o.texto, author: o.autor || "", sys: !!o.sistema, pub: !!o.publica, imgs: byObs[o.id] || [], files: [] }); });
    tickets.forEach(function (t) { t.notes.sort(function (a, b) { return a.t - b.t; }); });
    S.users = us.map(function (u, idx) {
        return {
            id: u.id,
            ordem: u.ordem_cadastro != null ? Number(u.ordem_cadastro) : (idx + 1),
            nome: u.nome,
            pc: u.pc,
            login: u.usuario_login || "",
            senha: "",
            senha_id: u.senha_id || null,
            hasVault: !!u.senha_id,
            email: u.email_usuario || "", email_senha_id: u.email_senha_id || null, emailHasVault: !!u.email_senha_id, emailSenha: "",
            mem: u.memoria || "",
            cpu: u.processador || "",
            dep: u.departamento || "",
            remoto: u.acesso_remoto || "",
            printCaminho: u.print_caminho || "",
            printUrl: u.print_caminho && urls[u.print_caminho] ? urls[u.print_caminho] : ""
        };
    });
    S.emails = pl.map(function (p) {
        return { id: p.id, email: normEmail(p.email), nome: p.nome || "", papel: p.papel === "admin" ? "admin" : "usuario", ativo: p.ativo !== false };
    }).sort(function (a, b) { return a.email.localeCompare(b.email, "pt-BR"); });
    S.tickets = tickets;
    loaded = true;
    if (adm) startRealtime(); // também vale quando a primeira carga falhou e a pessoa tentou de novo
}

async function persist(t) {
    var row = { titulo: t.title, descricao: t.desc || null, usuario_id: t.userId, categoria: t.cat, prioridade: t.prio, status: t.status, tecnico: t.tech || null, criado_em: iso(t.created), inicio: iso(t.start || t.created), termino: t.end ? iso(t.end) : null, atualizado_em: iso(t.updated), solicitante_nome: t.sNome || null, solicitante_pc: t.sPc || null, solicitante_dep: t.sDep || null };
    if (t._new && role !== "admin") {
        var rn = await sb.rpc("abrir_chamado", { p_id: t.id, p_titulo: t.title, p_descricao: t.desc || null, p_categoria: t.cat, p_prioridade: t.prio, p_nome: t.sNome || null, p_pc: t.sPc || null, p_dep: t.sDep || null, p_dispositivo: DEVICE_ID });
        t.num = Number(chk(rn)); t._new = false;
    } else if (t._new) {
        row.id = t.id; row.criado_em = iso(t.created); row.aberto_por = sess.user.id;
        var r = await sb.from("chamados").insert(row).select("num").single();
        t.num = chk(r).num; t._new = false;
    } else chk(await sb.from("chamados").update(row).eq("id", t.id));
    var q = (t._q || []).slice();
    for (var i = 0; i < q.length; i++) {
        var n = q[i];
        var ob1 = { id: n.id, chamado_id: t.id, autor: n.author || null, texto: n.text, sistema: n.sys, publica: !!n.pub, criado_em: iso(n.t) };
        chk(await (role === "admin" ? sb.from("observacoes").upsert(ob1) : sb.from("observacoes").insert(ob1)));
        var fl = n.files || [];
        for (var j = 0; j < fl.length; j++) {
            var blob = await (await fetch(fl[j])).blob(), path = t.id + "/" + n.id + "-" + j + ".jpg";
            var up = await sb.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: role === "admin" });
            if (up.error) throw new Error(authMsg(up.error.message));
            chk(await sb.from("anexos").insert({ observacao_id: n.id, caminho: path }));
        }
        n.files = [];
    }
    t._q = [];
}

async function act(fn, rb) {
    // o render() preserva o que estiver digitado, mesmo quando dá erro
    if (busy) return;
    busy = true; $("busy").hidden = false; setWarn("");
    try { await fn(); }
    catch (e) {
        setWarn("Erro: " + ((e && e.message) || e));
        if (rb) { try { await reload(); } catch (e2) { } }
        else { busy = false; $("busy").hidden = true; render(); return; }
    }
    busy = false; $("busy").hidden = true; render();
}

function log(t, text, author, pub) {
    var n = { id: uuid(), t: Date.now(), text: text, author: author || "", sys: !author, pub: !!pub, imgs: [], files: [] };
    t.notes.push(n); t.updated = Date.now(); (t._q = t._q || []).push(n); return n;
}

/* ----- encerramento e horários ----- */
function closePanel(t) { return '<div class="card warn"><h2>Encerrar chamado ' + pad(t.num) + ' como “' + closing.to + '”</h2><p style="margin-top:0">Não é possível fechar o chamado sem informar a <b>hora de início</b> e a <b>hora de término</b> do atendimento.</p><div class="grid"><div><label>Início *</label><input type="datetime-local" id="cs" value="' + lv(t.start || t.created) + '"></div><div><label>Término *</label><input type="datetime-local" id="ce"></div></div><p id="cerr" style="color:#dc2626;margin:0 0 8px"></p><button class="g" data-a="now">Usar hora atual no término</button> <button class="b" data-a="doclose">Confirmar encerramento</button> <button class="g" data-a="cancelclose">Cancelar</button></div>'; }
async function doClose() {
    var t = tk(closing.id), cs = $("cs").value, ce = $("ce").value, er = $("cerr");
    if (!cs || !ce) { er.textContent = "Informe a hora de início e a hora de término para encerrar o chamado."; return; }
    var s = fromLv(cs), e = fromLv(ce);
    if (e <= s) { er.textContent = "O término precisa ser depois do início."; return; }
    if (e > Date.now() + 6e4) { er.textContent = "O término não pode estar no futuro."; return; }
    var to = closing.to;
    await act(async function () {
        var old = t.status; t.start = s; t.end = e;
        log(t, "Status alterado de “" + old + "” para “" + to + "”. Início " + dt(s) + ", término " + dt(e) + " (tempo de atendimento: " + dur(s, e) + ").");
        t.status = to; closing = null; await persist(t);
    }, true);
}
async function timeChange(el) {
    setWarn("");
    var t = tk(sel), ms = fromLv(el.value), st = t.start || t.created;
    if (!el.value) { setWarn("Informe a data e a hora."); render(); return; }
    if (el.id === "cr") {
        if (ms > Date.now() + 6e4) { setWarn("A abertura não pode estar no futuro."); render(); return; }
        await act(async function () {
            var oldCr = t.created;
            if (!t.start || t.start === oldCr) t.start = ms;
            t.created = ms;
            log(t, "Hora de abertura ajustada de " + dt(oldCr) + " para " + dt(ms) + ".");
            await persist(t);
        }, true);
    } else if (el.id === "st") {
        if (t.status !== "Em andamento") { setWarn("A hora de início só pode ser informada ou alterada quando o status estiver em “Em andamento”."); render(); return; }
        if (t.end && ms >= t.end) { setWarn("O início precisa ser antes do término."); render(); return; }
        await act(async function () { log(t, "Hora de início ajustada de " + dt(st) + " para " + dt(ms) + "."); t.start = ms; await persist(t); }, true);
    } else {
        if (ms <= st) { setWarn("O término precisa ser depois do início."); render(); return; }
        if (ms > Date.now() + 6e4) { setWarn("O término não pode estar no futuro."); render(); return; }
        await act(async function () { log(t, "Hora de término ajustada para " + dt(ms) + "."); t.end = ms; await persist(t); }, true);
    }
}

/* ----- captcha (Turnstile) ----- */
function loadTurnstile(cb) {
    if (window.turnstile) { cb(); return; }
    if (window._cfQ) { window._cfQ.push(cb); return; }
    window._cfQ = [cb];
    var s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"; s.async = true;
    s.onload = function () { window._cfQ.forEach(function (fn) { fn(); }); window._cfQ = null; };
    document.head.appendChild(s);
}
function mountCaptcha() {
    captchaToken = ""; cfWidget = null;
    if (!TURNSTILE_SITE_KEY || !$("cf")) return;
    loadTurnstile(function () {
        if (!$("cf")) return;
        $("cf").innerHTML = "";
        cfWidget = turnstile.render("#cf", {
            sitekey: TURNSTILE_SITE_KEY,
            callback: function (t) { captchaToken = t; },
            "expired-callback": function () { captchaToken = ""; },
            "error-callback": function () { captchaToken = ""; }
        });
    });
}
function capOpt() { return TURNSTILE_SITE_KEY ? { captchaToken: captchaToken } : {}; }
function resetCaptcha() { captchaToken = ""; try { if (window.turnstile && cfWidget !== null) turnstile.reset(cfWidget); } catch (e) { } }

/* ----- telas ----- */
function updatePassBox(targetEmail) {
    var em = esc(targetEmail || (sess && sess.user && sess.user.email) || "");
    return '<div class="card" style="max-width:460px;margin:16px auto"><h2>Atualizar senha</h2>'
        + (em ? '<p style="margin:0 0 10px;color:var(--mut);font-size:13px">E-mail: <b>' + em + '</b></p>' : '')
        + '<div class="grid">'
        + '<div><label>Senha antiga *</label><input id="pw_old" type="password" autocomplete="current-password"></div>'
        + '<div><label>Nova senha (mín. 6) *</label><input id="pw_new" type="password" autocomplete="new-password"></div>'
        + '<div><label>Repetir nova senha *</label><input id="pw_new2" type="password" autocomplete="new-password"></div>'
        + '</div>'
        + '<p id="pw_msg" style="margin:0 0 8px;font-size:13px"></p>'
        + '<button class="b" data-a="chgpw" data-em="' + em + '">Atualizar senha</button> '
        + '<button class="g" data-a="recpw" data-em="' + em + '">Não sei a senha antiga (recuperar por e-mail)</button>'
        + '</div>';
}

function loginView() {
    var up = loginMode === "up";
    var html = '<div class="card" style="max-width:380px;margin:40px auto"><h2>' + (up ? "Criar conta" : "Entrar") + '</h2>'
        + (up ? '<div style="margin-bottom:10px"><label>Seu nome</label><input id="sn" autocomplete="name"></div>' : '')
        + '<div style="margin-bottom:10px"><label>E-mail</label><input id="le" type="email" autocomplete="username" value="' + (up ? esc(existingSignupEmail) : esc(DEFAULT_EMAIL)) + '"></div>'
        + '<div style="margin-bottom:10px"><label>Senha' + (up ? ' (mín. 6 caracteres)' : '') + '</label><input id="lp" type="password" autocomplete="' + (up ? "new-password" : "current-password") + '" value="' + (up ? "" : esc(DEFAULT_PASS)) + '"></div>'
        + (up ? '<div style="margin-bottom:10px"><label>Confirmar senha</label><input id="lp2" type="password" autocomplete="new-password"></div>' : '')
        + '<p id="lerr" style="color:#dc2626;margin:0 0 8px">' + esc(loginNote) + '</p>'
        + (up && askUpdatePass && !showUpdatePassForm
            ? '<div class="card warn" style="margin:10px 0"><p style="margin:0 0 8px">O e-mail <b>' + esc(existingSignupEmail) + '</b> já existe. Deseja atualizar a senha?</p>'
            + '<button class="b" data-a="open_upd_pw">Sim, atualizar senha</button> '
            + '<button class="g" data-a="cancel_upd_pw">Não</button></div>'
            : '')
        + (TURNSTILE_SITE_KEY ? '<div id="cf" style="margin:8px 0"></div>' : '')
        + '<button class="b" data-a="' + (up ? "signup" : "login") + '">' + (up ? "Criar conta" : "Entrar") + '</button> '
        + '<button class="g" data-a="lmode" data-v="' + (up ? "in" : "up") + '">' + (up ? "Já tenho conta" : "Criar conta") + '</button></div>';

    if (up && showUpdatePassForm) {
        html += updatePassBox(existingSignupEmail);
    }
    return html;
}
function recoveryView() {
    return '<div class="card" style="max-width:420px;margin:40px auto">'
        + '<h2>Criar nova senha</h2>'
        + '<p style="margin:0 0 12px;color:var(--mut);font-size:13px">Link confirmado. Digite sua nova senha abaixo.</p>'
        + '<div style="margin-bottom:10px"><label>Nova senha (mín. 6) *</label><input id="rec_new" type="password" autocomplete="new-password"></div>'
        + '<div style="margin-bottom:10px"><label>Repetir nova senha *</label><input id="rec_new2" type="password" autocomplete="new-password"></div>'
        + '<p id="rec_msg" style="margin:0 0 8px;font-size:13px;color:#dc2626"></p>'
        + '<button class="b" data-a="saverec">Salvar nova senha</button>'
        + '</div>';
}
/* ----- mantém o que foi digitado quando a tela é redesenhada ----- */
var DRAFT_IDS = ["sn", "gn", "gp", "gd", "gc", "gpr", "gt", "gdesc", "fu", "fc", "fp", "ft", "fd", "nt", "na", "np", "up", "ul", "us", "um", "uc", "un", "ud", "uem", "ues", "uesd", "ur", "em_new"];
function screenKey() { return [!!sess, loaded, recoveryMode, loginMode, role, view, sel, form === "t", form && form.u].join("|"); }
function takeDraft() {
    var d = {};
    DRAFT_IDS.forEach(function (id) { var e = $(id); if (e) d[id] = e.type === "checkbox" ? e.checked : e.value; });
    var a = document.activeElement;
    if (a && a.id && a.id in d) { d._focus = a.id; try { d._pos = [a.selectionStart, a.selectionEnd]; } catch (x) { } }
    return d;
}
function putDraft(d) {
    DRAFT_IDS.forEach(function (id) { var e = $(id); if (e && id in d) { if (e.type === "checkbox") e.checked = d[id]; else e.value = d[id]; } });
    if (d._focus && $(d._focus)) { $(d._focus).focus(); try { if (d._pos && d._pos[0] != null) $(d._focus).setSelectionRange(d._pos[0], d._pos[1]); } catch (x) { } }
}
function render() {
    var key = screenKey(), draft = (key === lastKey && !dropDraft) ? takeDraft() : null;
    lastKey = key; dropDraft = false;
    draw();
    if (draft) putDraft(draft);
}
function draw() {
    $("nav").innerHTML = sess
        ? (role === "admin" ? [["tickets", "Chamados"], ["users", "Usuários"], ["emails", "E-mails"], ["reports", "Relatórios"], ["audit", "Histórico"]] : []).map(function (x) {
            return '<button data-a="tab" data-v="' + x[0] + '" class="' + (view === x[0] ? "on" : "") + '">' + x[1] + '</button>';
        }).join("") + (role === "admin" && window.Notification && Notification.permission === "default" ? '<button data-a="notif" title="Ativar avisos de novos chamados">🔔</button>' : '') + '<button data-a="refresh" title="Atualizar">↻</button><small>' + esc(sess.user && sess.user.email) + '</small><button data-a="logout">Sair</button>'
        : "";
    updateNavArrows();
    if (recoveryMode) {
        $("app").innerHTML = recoveryView();
        return;
    }
    if (!sess) { $("app").innerHTML = loginView(); mountCaptcha(); return; }
    if (!loaded) { $("app").innerHTML = '<div class="card empty">Carregando…<br><br><button class="g" data-a="refresh">Tentar novamente</button></div>'; return; }
    if (role !== "admin") {
        $("app").innerHTML = (sel && tk(sel)) ? portalDetail(tk(sel)) : portalView();
        if (isShared() && !(sel && tk(sel))) scheduleLocalValidation(false);
        return;
    }
    if (view === "users") { $("app").innerHTML = usersView(); userRows(); }
    else if (view === "emails") $("app").innerHTML = emailsView();
    else if (view === "reports") $("app").innerHTML = reportsView();
    else if (view === "audit") $("app").innerHTML = auditView();
    else $("app").innerHTML = (sel && tk(sel) ? detail(tk(sel)) : listView());
    if (view === "tickets" && !(sel && tk(sel))) rows();
}
function listView() {
    var c = {}; ST.forEach(function (s) { c[s] = S.tickets.filter(function (t) { return t.status === s; }).length; });
    var h = '<div class="card"><div class="bar"><input id="q" placeholder="Buscar por título, descrição, pessoa, PC, técnico ou número…" value="' + esc(f.q) + '"><button class="b" data-a="newt">+ Novo chamado</button></div>';
    h += '<div class="chips"><span tabindex="0" role="button" class="chip ' + (f.st ? "" : "on") + '" data-a="fst" data-v="">Todos (' + S.tickets.length + ')</span>' + ST.map(function (s) { return '<span tabindex="0" role="button" class="chip ' + (f.st === s ? "on" : "") + '" data-a="fst" data-v="' + s + '">' + s + ' (' + c[s] + ')</span>'; }).join("") + '</div>';
    if (form === "t") h += ticketForm();
    return h + '<div id="rows"></div></div>';
}
function ticketForm() {
    if (!S.users.length) return '<div class="card empty">Cadastre pelo menos um usuário antes de abrir um chamado. <br><br><button class="b" data-a="tab" data-v="users">Ir para Usuários</button></div>';
    return '<div class="card"><h2>Novo chamado</h2><div class="grid"><div><label>Usuário solicitante</label><select id="fu">' + S.users.map(function (u) { return '<option value="' + u.id + '">' + esc(u.nome) + " — " + esc(u.pc) + '</option>'; }).join("") + '</select></div><div><label>Categoria</label><select id="fc">' + opts(CAT) + '</select></div><div><label>Prioridade</label><select id="fp">' + opts(PR, "Média") + '</select></div></div><div style="margin-bottom:10px"><label>Título</label><input id="ft" style="width:100%;box-sizing:border-box"></div><div style="margin-bottom:10px"><label>Descrição do problema</label><textarea id="fd"></textarea>' + attachBox() + '</div><button class="b" data-a="savet">Abrir chamado</button> <button class="g" data-a="cancel">Cancelar</button></div>';
}

function rows() {
    var terms = normBusca(f.q).trim().split(/\s+/).filter(Boolean);
    var filtered = S.tickets.filter(function (t) {
        if (f.st && t.status !== f.st) return false;
        if (!terms.length) return true;
        var u = user(t.userId) || {};
        var obs = (t.notes || []).filter(function (n) { return !n.sys; }).map(function (n) { return n.text; }).join(" ");
        var hay = normBusca([pad(t.num), t.title, t.desc, u.nome || t.sNome, u.pc || t.sPc, u.dep || t.sDep, t.cat, t.tech, obs].join(" "));
        return terms.every(function (w) { return hay.indexOf(w) > -1; });
    }).sort(function (a, b) { return (b.num || 0) - (a.num || 0); });

    var visible = filtered.slice(0, rowLimit);
    var restCount = filtered.length - visible.length;

    var html = visible.length ? visible.map(function (t) {
        var u = user(t.userId) || { nome: t.sNome || "(sem vínculo)", pc: t.sPc || "-" };
        var obsList = (t.notes || []).filter(function (n) { return !n.sys && n.text; });
        var obsHtml = obsList.length
            ? '<div class="row-obs"><div class="obs-first">'
            + (obsList[0].author ? "<b>" + esc(obsList[0].author) + ":</b> " : "")
            + esc(obsList[0].text)
            + '</div></div>'
            : "";
        return '<div class="row' + (t.status === "Aberto" ? " aberto" : "") + '" tabindex="0" role="button" data-a="open" data-v="' + t.id + '">'
            + '<span class="num">' + pad(t.num) + '</span>'
            + '<div class="grow">'
            + '<div class="t">' + esc(t.title) + '</div>'
            + obsHtml
            + '<small>' + esc(u.nome) + " · " + esc(u.pc) + " · " + esc(t.cat) + " · " + dt(t.end || t.updated) + (t.end ? " · ⏱ " + dur(t.start || t.created, t.end) : "") + '</small>'
            + '</div>'
            + '<span class="pr ' + esc(t.prio) + '">' + esc(t.prio) + '</span>'
            + pill(t.status)
            + '</div>';
    }).join("") : '<div class="empty">Nenhum chamado encontrado.</div>';

    if (restCount > 0) {
        html += '<div style="text-align:center;margin-top:12px"><button class="g" data-a="more_rows">Exibir mais (' + restCount + ' restante' + (restCount > 1 ? "s" : "") + ')</button></div>';
    }

    $("rows").innerHTML = html;
}

function detail(t) {
    var u = user(t.userId) || { nome: t.sNome || "(sem vínculo)", pc: t.sPc || "-", dep: t.sDep || "" };
    var delBtn = role === "admin"
        ? ' <button class="g r" data-a="deltk" data-v="' + t.id + '">' + (form && form.deltk === t.id ? "Confirmar exclusão?" : "Excluir chamado") + '</button>'
        : "";
    var h = '<button class="g" data-a="back">← Voltar</button>' + delBtn + (closing && closing.id === t.id ? closePanel(t) : "") + '<div class="card" style="margin-top:12px"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span class="num">' + pad(t.num) + '</span><h2 style="margin:0;flex:1">' + esc(t.title) + '</h2>' + pill(t.status) + '</div>';
    h += '<p style="white-space:pre-wrap">' + esc(t.desc || "Sem descrição.") + '</p><div class="grid">';
    h += '<div><label>Status</label><select data-a="chg" data-k="status">' + opts(ST, t.status) + '</select></div><div><label>Prioridade</label><select data-a="chg" data-k="prio">' + opts(PR, t.prio) + '</select></div><div><label>Categoria</label><select data-a="chg" data-k="cat">' + opts(CAT, t.cat) + '</select></div>';
    h += '<div><label>Técnico responsável</label><input id="tec" value="' + esc(t.tech || "") + '" placeholder="Quem está atendendo"></div><div><label>Abertura do chamado</label><input type="datetime-local" id="cr" value="' + lv(t.created) + '"></div><div><label>Início do atendimento</label><input type="datetime-local" id="st" value="' + (t.start ? lv(t.start) : (t.status === "Em andamento" ? lv(Date.now()) : "")) + '"' + (t.status !== "Em andamento" ? " disabled" : "") + '></div><div><label>Término</label><input type="datetime-local" id="en" value="' + (t.end ? lv(t.end) : "") + '"' + (CL.indexOf(t.status) < 0 ? " disabled" : "") + '></div><div><label>Tempo de atendimento</label><div style="padding:8px 0;font-weight:600">' + (t.end ? dur(t.start || t.created, t.end) : CL.indexOf(t.status) > -1 ? "término não informado" : "em andamento: " + dur(t.start || t.created, Date.now())) + '</div></div></div>';
    h += '<p style="color:var(--mut);font-size:13px;margin:0 0 8px">⏱ Para marcar como Resolvido ou Fechado é obrigatório informar a hora de início e a hora de término.</p><small style="color:var(--mut)">👤 ' + esc(u.nome) + " · 💻 " + esc(u.pc) + (u.dep ? " · 🏢 " + esc(u.dep) : "") + (u.email ? " · ✉️ " + esc(u.email) : "") + (u.remoto ? " · 🖥️ Remoto: " + esc(u.remoto) : "") + (u.mem || u.cpu ? " · 🖥 " + esc([u.mem, u.cpu].filter(Boolean).join(" / ")) : "") + " · aberto em " + dt(t.created) + (t.ipOrigem ? " · IP: " + esc(t.ipOrigem) : "") + (t.disp ? " · dispositivo " + esc(t.disp.slice(0, 8)) : "") + '</small>' + (!t.userId && S.users.length ? '<div style="margin-top:10px;max-width:360px"><label>Vincular à máquina cadastrada</label><select data-a="link"><option value="">Selecione…</option>' + S.users.map(function (x) { return '<option value="' + x.id + '">' + esc(x.nome) + " — " + esc(x.pc) + '</option>'; }).join("") + '</select></div>' : "") + '</div>';
    h += '<div class="card"><h2>Observações</h2><div class="tl">' + t.notes.slice().reverse().map(function (n) { return '<div class="nt ' + (n.sys ? "sys" : "") + '"><small>' + esc(n.author || "Sistema") + " · " + dt(n.t) + (n.pub ? " · 👁 visível ao solicitante" : "") + '</small><p>' + esc(n.text) + '</p>' + imgsHtml(n.imgs) + '</div>'; }).join("") + '</div>';
    h += '<hr style="border:0;border-top:1px solid var(--bd);margin:14px 0"><div class="bar"><input id="na" style="flex:0 1 220px" placeholder="Seu nome" value="' + esc(S.author || "") + '"></div><textarea id="nt" placeholder="Escreva uma observação sobre o atendimento…"></textarea>' + attachBox() + '<label style="display:flex;gap:6px;align-items:center;margin:8px 0 0;font-size:13px;color:var(--tx)"><input type="checkbox" id="np" style="width:auto"> Mostrar esta observação ao solicitante (ele vê em “Meus chamados”)</label><div style="margin-top:8px"><button class="b" data-a="note">Adicionar observação</button></div></div>';
    return h;
}
function fi(l, id, v, ph) { return '<div><label>' + l + '</label><input id="' + id + '" value="' + v + '"' + (ph ? ' placeholder="' + ph + '"' : "") + '></div>'; }
function normBusca(v) {
    return String(v || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}
function getFilteredUsers() {
    var terms = normBusca(uf.q).trim().split(/\s+/).filter(Boolean);
    var list = S.users.filter(function (u) {
        if (!terms.length) return true;
        var hay = normBusca((u.nome || "") + " " + (u.pc || "") + " " + (u.login || "") + " " + (u.email || ""));
        return terms.every(function (w) { return hay.indexOf(w) > -1; });
    });
    return list.sort(function (a, b) {
        if (uf.sort === "nome_desc") return b.nome.localeCompare(a.nome, "pt-BR");
        if (uf.sort === "cad_asc") return (a.ordem || 0) - (b.ordem || 0);
        if (uf.sort === "cad_desc") return (b.ordem || 0) - (a.ordem || 0);
        return a.nome.localeCompare(b.nome, "pt-BR");
    });
}
function userRows() {
    var box = $("uro");
    if (!box) return;
    var list = getFilteredUsers();
    var cnt = $("ucnt");
    if (cnt) cnt.textContent = list.length === S.users.length
        ? "Usuários (" + S.users.length + ")"
        : "Usuários (" + list.length + " de " + S.users.length + ")";
    box.innerHTML = list.length ? list.map(function (u) {
        var n = S.tickets.filter(function (t) { return t.userId === u.id; }).length;
        var extra = [
            u.mem ? "🧠 " + esc(u.mem) : "",
            u.cpu ? "⚙️ " + esc(u.cpu) : "",
            u.remoto ? "🖥️ Remoto: " + esc(u.remoto) : "",
            n + " chamado(s)"
        ].filter(Boolean).join(" · ");
        var canShowPw = !!(u.senha || u.hasVault);
        var pwShown = !!(u._pwOpen && canShowPw);
        var pwText = pwShown ? (u.senha || "(vazia)") : "••••••";
        var pwBtnLabel = pwShown ? "ocultar" : "mostrar";
        var pwOnAttr = pwShown ? "1" : "0";
        var imgHtml = u.printUrl
            ? '<div style="margin-top:6px"><img class="th" src="' + esc(u.printUrl) + '" alt="print" style="max-height:48px;border-radius:4px"></div>'
            : "";
        return '<div class="row" style="cursor:default"><div class="grow"><div class="t">' + esc(u.nome) + (u.dep ? " · " + esc(u.dep) : "") + '</div>'
            + '<small>💻 ' + esc(u.pc) + (u.login ? " · login: " + esc(u.login) : "")
            + (canShowPw ? ' · 🔑 <span id="pw-' + u.id + '" data-on="' + pwOnAttr + '">' + esc(pwText) + '</span> <button class="g" style="padding:1px 8px;font-size:12px" data-a="pw" data-v="' + u.id + '">' + pwBtnLabel + '</button>' : "") + '</small>'
            + (u.email || u.emailHasVault ? '<small>✉️ ' + esc(u.email || "(sem endereço)") + (u.emailHasVault ? ' · 🔑 <span id="pwe-' + u.id + '">' + (u._pweOpen ? esc(u.emailSenha || "(vazia)") : "••••••") + '</span> <button class="g" style="padding:1px 8px;font-size:12px" data-a="pwe" data-v="' + u.id + '">' + (u._pweOpen ? "ocultar" : "mostrar") + '</button>' : "") + '</small>' : "")
            + '<small>' + extra + '</small>'
            + imgHtml
            + '</div>'
            + '<button class="g" data-a="editu" data-v="' + u.id + '">Editar</button>'
            + '<button class="g r" data-a="delu" data-v="' + u.id + '">' + (form && form.del === u.id ? "Confirmar?" : "Excluir") + '</button>'
            + '</div>';
    }).join("") : '<div class="empty">Nenhum usuário encontrado.</div>';
}
function usersView() {
    var e = form && form.u ? user(form.u) : null, g = function (k) { return esc(e && e[k]); };
    var showPrint = uPrintData || (e && e.printUrl && !(form && form.clearPrint) ? e.printUrl : "");
    var sortOpts = [
        ["nome_asc", "Ordem alfabética (A → Z)"],
        ["nome_desc", "Ordem alfabética ao contrário (Z → A)"],
        ["cad_asc", "Ordem de cadastro (mais antigos)"],
        ["cad_desc", "Ordem de cadastro ao contrário (mais novos)"]
    ].map(function (o) {
        return '<option value="' + o[0] + '"' + (uf.sort === o[0] ? " selected" : "") + '>' + o[1] + '</option>';
    }).join("");
    var h = '<div class="card"><h2>' + (e ? "Editar usuário" : "Cadastrar usuário") + '</h2><div class="grid">'
        + fi("Nome do computador *", "up", g("pc"), "ex.: PC-FINANCEIRO-02")
        + fi("Nome de usuário de entrada", "ul", g("login"), "ex.: maria.silva")
        + '<div><label>Senha</label><div style="display:flex;gap:6px"><input id="us" type="password" autocomplete="off" value="' + g("senha") + '" style="flex:1"><button type="button" class="g" data-a="tgl">mostrar</button></div></div>'
        + fi("Memória", "um", g("mem"), "ex.: 8 GB")
        + fi("Processador", "uc", g("cpu"), "ex.: Intel Core i5-10400")
        + fi("Quem usa *", "un", g("nome"), "ex.: Maria")
        + fi("Departamento", "ud", g("dep"), "ex.: Financeiro")
        + fi("E-mail do usuário", "uem", g("email"), "ex.: maria@empresa.com")
        + '<div><label>Senha do e-mail' + (e && e.emailHasVault ? ' (em branco = manter a atual)' : ' (opcional)') + '</label><div style="display:flex;gap:6px"><input id="ues" type="password" autocomplete="new-password" value="" style="flex:1"><button type="button" class="g" data-a="tgle">mostrar</button></div>'
        + (e && e.emailHasVault ? '<label style="display:flex;gap:6px;align-items:center;margin-top:6px;font-size:13px;color:var(--tx)"><input type="checkbox" id="uesd" style="width:auto"> Remover a senha do e-mail salva</label>' : '') + '</div>'
        + fi("Acesso remoto", "ur", g("remoto"), "ex.: AnyDesk 123 456 789")
        + '<div style="grid-column:1/-1"><label>Print / Foto da máquina ou tela</label>'
        + '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">'
        + '<label class="g" style="cursor:pointer;padding:7px 12px;border:1px solid var(--bd);border-radius:6px">📷 Escolher print/foto<input type="file" id="ufi" accept="image/*" hidden></label>'
        + '<small style="color:var(--mut)">Ou aperte <b>Ctrl+V</b> para colar um print screen</small>'
        + '</div>'
        + '<div id="uprint_box" style="display:' + (showPrint ? "block" : "none") + ';margin-top:8px">'
        + '<img id="uprint_prev" class="th" src="' + esc(showPrint) + '" alt="print usuário" style="display:block;max-height:180px;margin-bottom:6px;border-radius:6px">'
        + '<button type="button" class="g" data-a="rmuprint">Remover print</button>'
        + '</div></div>'
        + '</div><button class="b" data-a="saveu">' + (e ? "Salvar alterações" : "Cadastrar") + '</button>' + (e ? ' <button class="g" data-a="cancel">Cancelar</button>' : "") + '</div>';
    h += '<div class="card"><h2 id="ucnt">Usuários (' + S.users.length + ')</h2>'
        + '<div class="bar" style="gap:8px;flex-wrap:wrap;margin-bottom:12px">'
        + '<input id="uq" placeholder="Buscar por nome de usuário, computador, quem usa ou e-mail…" value="' + esc(uf.q) + '" style="flex:1;min-width:220px">'
        + '<select id="usort" style="min-width:230px">' + sortOpts + '</select>'
        + '</div><div id="uro" class="wrap"></div></div>';
    return h;
}

function emailsView() {
    var me = sess && sess.user && sess.user.id;
    var h = '<div class="card"><h2>Dar permissão de administrador</h2>'
        + '<p style="margin:0 0 10px;color:var(--mut);font-size:13px">Digite o e-mail de uma conta que já foi criada (a pessoa precisa clicar em “Criar conta” antes).</p>'
        + '<div class="bar"><input id="em_new" type="email" placeholder="ex.: pessoa@empresa.com"><button class="b" data-a="mkadm">Dar permissão ADM</button></div></div>';
    h += '<div class="card"><h2>Contas cadastradas (' + S.emails.length + ')</h2>';
    h += S.emails.length ? S.emails.map(function (c) {
        var self = c.id === me, shared = c.email === normEmail(DEFAULT_EMAIL);
        var n = S.tickets.filter(function (t) { return t.owner === c.id; }).length;
        var btns = self ? '<small style="color:var(--mut)">(você)</small>'
            : '<button class="g" data-a="toggrole" data-v="' + c.id + '">' + (c.papel === "admin" ? "Remover ADM" : "Tornar ADM") + '</button>'
            + '<button class="g" data-a="toggativo" data-v="' + c.id + '">' + (c.ativo ? "Inativar" : "Reativar") + '</button>'
            + '<button class="g r" data-a="delemail" data-v="' + c.id + '">' + (form && form.delem === c.id ? "Confirmar exclusão?" : "Excluir") + '</button>';
        return '<div class="row" style="cursor:default"><div class="grow"><div class="t">' + esc(c.email) + (c.nome ? " · " + esc(c.nome) : "") + '</div>'
            + '<small>' + (c.papel === "admin" ? "Administrador" : "Usuário") + (shared ? " · conta compartilhada" : "") + " · " + n + ' chamado(s)</small></div>'
            + '<span class="pill" style="color:var(--' + (c.ativo ? "s-resolvido" : "s-fechado") + ')">' + (c.ativo ? "Ativa" : "Inativa") + '</span>' + btns + '</div>';
    }).join("") : '<div class="empty">Nenhuma conta cadastrada.</div>';
    return h + '</div>';
}

/* ----- tela do usuário comum ----- */
function isShared() { return !!DEFAULT_EMAIL && !!sess && normEmail(sess.user && sess.user.email) === normEmail(DEFAULT_EMAIL); }
function localList() { try { return JSON.parse(localStorage.getItem("chamados_locais") || "[]"); } catch (e) { return []; } }
function saveLocalList(l) { try { localStorage.setItem("chamados_locais", JSON.stringify((l || []).slice(0, 30))); } catch (e) { } }
function pushLocal(x) { var l = localList(); l.unshift(x); saveLocalList(l); }

function isLocalItemValid(item, dbRow) {
    if (!item || !dbRow) return false;
    if (item.id && dbRow.id && String(item.id) !== String(dbRow.id)) return false;
    if (item.n != null && dbRow.num != null && Number(item.n) !== Number(dbRow.num)) return false;
    if (item.t != null && dbRow.titulo != null && String(item.t).trim() !== String(dbRow.titulo).trim()) return false;
    if (item.d != null && dbRow.criado_em) {
        var dbMs = Date.parse(dbRow.criado_em);
        if (!isNaN(dbMs) && Math.abs(dbMs - Number(item.d)) > 120000) return false;
    }
    return true;
}

async function validateLocalTickets(force) {
    if (!isShared() || !sess) return false;
    var items = localList();
    if (!items.length) return false;
    var now = Date.now();
    if (!force && (now - localValidatedAt) < 15000) return false;
    localValidatedAt = now;

    var ids = items.map(function (x) { return x.id; }).filter(Boolean);
    if (!ids.length) { saveLocalList([]); return true; }

    var rows = [];
    try {
        var res = await sb.rpc("validar_chamados_locais", { p_ids: ids });
        if (res.error) return false; // sem a função no banco, mantém a lista como está
        rows = res.data || [];
    } catch (e) {
        return false;
    }

    var byId = {}, byNum = {};
    rows.forEach(function (r) {
        if (r.id) byId[String(r.id)] = r;
        if (r.num != null) byNum[Number(r.num)] = r;
    });

    var valid = items.filter(function (item) {
        var row = (item.id && byId[String(item.id)]) || (item.n != null && byNum[Number(item.n)]) || null;
        return isLocalItemValid(item, row);
    });

    if (valid.length !== items.length) {
        saveLocalList(valid);
        return true;
    }
    return false;
}

function scheduleLocalValidation(force) {
    if (!isShared() || !sess) return;
    setTimeout(async function () {
        if (!isShared() || !sess || userBusy()) return;
        var changed = await validateLocalTickets(!!force);
        if (changed && !userBusy()) {
            var box = $("shared_list_box");
            if (box) box.outerHTML = sharedCard();
        }
    }, 50);
}

function sharedCard() {
    var l = localList();
    return '<div id="shared_list_box" class="card"><h2>Chamados abertos neste computador (' + l.length + ')</h2>'
        + (l.length ? l.map(function (x) { return '<div class="row" style="cursor:default"><span class="num">' + pad(x.n) + '</span><div class="grow"><div class="t">' + esc(x.t) + '</div><small>' + dt(x.d) + '</small></div></div>'; }).join("") : '<div class="empty">Nenhum chamado aberto por aqui ainda.</div>')
        + '<small style="color:var(--mut)">Para acompanhar o andamento e ver as respostas da equipe, entre com uma conta própria (botão “Criar conta”).</small></div>';
}
function portalView() {
    var h = portalViewBase();
    if (!isShared()) return h;
    var cut = h.lastIndexOf('<div class="card"><h2>Meus chamados');
    h = (cut > -1 ? h.slice(0, cut) : h) + sharedCard();
    return h.replace('as respostas aparecem em “Meus chamados”, logo abaixo.', 'anote o número. Para acompanhar as respostas, crie uma conta própria.');
}
function portalViewBase() {
    var mine = S.tickets.slice().sort(function (a, b) { return b.created - a.created; });
    return (sent ? '<div class="card" style="border-color:var(--s-resolvido)">✅ Chamado <b>' + pad(sent) + '</b> aberto com sucesso! Guarde esse número. A equipe de TI vai atender em breve e as respostas aparecem em “Meus chamados”, logo abaixo.</div>' : '')
        + '<div class="card"><h2>Abrir chamado</h2><div class="grid">'
        + fi("Seu nome *", "gn", "", "Seu nome") + fi("Nome do computador", "gp", "", "ex.: PC-FINANCEIRO-02 (opcional)") + fi("Departamento", "gd", "")
        + '<div><label>Categoria</label><select id="gc">' + opts(CAT) + '</select></div><div><label>Prioridade</label><select id="gpr">' + opts(PR, "Média") + '</select></div></div>'
        + '<div style="margin-bottom:10px"><label>Título *</label><input id="gt" style="width:100%;box-sizing:border-box" placeholder="Resuma o problema"></div>'
        + '<div style="margin-bottom:10px"><label>Descrição do problema</label><textarea id="gdesc"></textarea>' + attachBox() + '</div><button class="b" data-a="sendt">Abrir chamado</button></div>'
        + '<div class="card"><h2>Meus chamados (' + mine.length + ')</h2>' + (mine.length ? mine.map(function (t) { return '<div class="row' + (t.status === "Aberto" ? " aberto" : "") + '" tabindex="0" role="button" data-a="open" data-v="' + t.id + '"><span class="num">' + pad(t.num) + '</span><div class="grow"><div class="t">' + esc(t.title) + '</div><small>' + dt(t.created) + '</small></div>' + pill(t.status) + '</div>'; }).join("") : '<div class="empty">Você ainda não abriu chamados.</div>') + '</div>';
}

/* ----- avisos em tempo real e atualização automática ----- */
function toast(msg) {
    var t = $("toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
    t.textContent = msg; t.hidden = false;
    clearTimeout(window._tt); window._tt = setTimeout(function () { t.hidden = true; }, 9000);
}
function beep() {
    try {
        var C = window.AudioContext || window.webkitAudioContext, c = new C(), o = c.createOscillator(), g = c.createGain();
        o.connect(g); g.connect(c.destination); o.frequency.value = 880; g.gain.value = 0.05; o.start();
        setTimeout(function () { o.stop(); c.close(); }, 180);
    } catch (e) { }
}
function userBusy() {
    var a = document.activeElement, tag = a && a.tagName;
    return busy || form === "t" || !!(form && form.u) || pend.length > 0 || !!closing || tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}
async function silentReload() {
    try { await reload(); render(); } catch (e) { if (!sess) render(); }
}
function syncSoon() {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(function () {
        if (!sess || role !== "admin") return;
        if (busy) { syncSoon(); return; }
        if (userBusy()) { toast("Há novidades. Clique em ↻ para atualizar a lista."); return; }
        silentReload();
    }, 1500);
}
function notifyNew(r) {
    if (!r || (sess && r.aberto_por === sess.user.id)) return;
    news++; document.title = "(" + news + ") Central de Chamados";
    var msg = "Novo chamado " + pad(r.num) + ": " + (r.titulo || "") + (r.solicitante_nome ? " — " + r.solicitante_nome : "");
    toast("🆕 " + msg); beep();
    try { if (window.Notification && Notification.permission === "granted") new Notification(msg); } catch (e) { }
}
function startRealtime() {
    if (role !== "admin" || rt) return;
    rt = sb.channel("chamados-rt")
        .on("postgres_changes", { event: "*", schema: "public", table: "chamados" }, function (p) { if (p.eventType === "INSERT") notifyNew(p.new); syncSoon(); })
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "observacoes" }, function () { syncSoon(); })
        .subscribe();
}
function stopRealtime() { if (rt) { try { sb.removeChannel(rt); } catch (e) { } rt = null; } }
window.addEventListener("focus", function () { news = 0; document.title = "Central de Chamados"; if (isShared() && sess && loaded) scheduleLocalValidation(true); });
setInterval(function () { if (!document.hidden && sess && role === "admin" && loaded && !busy && !userBusy()) silentReload(); }, 120000);
document.addEventListener("visibilitychange", function () { if (!document.hidden && sess && role === "admin" && loaded) syncSoon(); });

/* ----- relatórios e exportação ----- */
function inPeriod(t) {
    var from = f.rf ? Date.parse(f.rf + "T00:00:00") : 0, to = f.rt ? Date.parse(f.rt + "T23:59:59") : Infinity;
    return t.created >= from && t.created <= to;
}
function depOf(t) { var u = user(t.userId); return (u && u.dep) || t.sDep || "(sem departamento)"; }
function whoOf(t) { var u = user(t.userId); return u ? u.nome : (t.sNome || "(sem nome)"); }
function countBy(list, fn) {
    // junta nomes iguais sem diferenciar maiúsculas, acentos ou espaços; mostra a grafia mais usada
    var o = Object.create(null);
    list.forEach(function (t) {
        var nome = String(fn(t) || "").trim().replace(/\s+/g, " ") || "(vazio)";
        var g = o[normBusca(nome)] || (o[normBusca(nome)] = { total: 0, grafias: Object.create(null) });
        g.total++; g.grafias[nome] = (g.grafias[nome] || 0) + 1;
    });
    return Object.keys(o).map(function (k) {
        var gr = o[k].grafias;
        var rotulo = Object.keys(gr).sort(function (a, b) { return gr[b] - gr[a]; })[0];
        return [rotulo, o[k].total];
    }).sort(function (a, b) { return b[1] - a[1]; });
}
function barCard(title, rows) {
    var max = rows.reduce(function (m, r) { return Math.max(m, r[1]); }, 1);
    return '<div class="card"><h2>' + title + '</h2>' + (rows.length ? rows.map(function (r) {
        return '<div class="bar-row"><span class="bar-l" title="' + esc(r[0]) + '">' + esc(r[0]) + '</span><span class="bar-t"><i style="width:' + Math.round(r[1] / max * 100) + '%"></i></span><b>' + r[1] + '</b></div>';
    }).join("") : '<div class="empty">Sem dados no período.</div>') + '</div>';
}
function reportsView() {
    var list = S.tickets.filter(inPeriod);
    var closed = list.filter(function (t) { return CL.indexOf(t.status) > -1; });
    var timed = list.filter(function (t) { return t.end; });
    var avg = timed.length ? timed.reduce(function (s, t) { return s + (t.end - (t.start || t.created)); }, 0) / timed.length : 0;
    var urg = list.filter(function (t) { return t.prio === "Urgente" && CL.indexOf(t.status) < 0; }).length;
    var byMonth = countBy(list, function (t) { var d = new Date(t.created); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"); }).sort(function (a, b) { return a[0] < b[0] ? 1 : -1; });
    var stat = function (n, l) { return '<div class="stat"><b>' + n + '</b><span>' + l + '</span></div>'; };
    return '<div class="card"><h2>Relatórios</h2><div class="bar" style="align-items:flex-end">'
        + '<div><label>De</label><input type="date" id="rp_from" value="' + esc(f.rf || "") + '"></div>'
        + '<div><label>Até</label><input type="date" id="rp_to" value="' + esc(f.rt || "") + '"></div>'
        + '<button class="g" data-a="rp_clear">Limpar período</button>'
        + '<button class="b" data-a="export_csv">Exportar CSV (Excel)</button>'
        + '<button class="g" data-a="export_json">Backup completo (JSON)</button></div>'
        + '<small style="color:var(--mut)">O backup JSON inclui chamados, observações e máquinas (sem senhas e sem prints).</small></div>'
        + '<div class="stats">' + stat(list.length, "chamados no período") + stat(list.length - closed.length, "em aberto") + stat(closed.length, "encerrados")
        + stat(timed.length ? dur(0, avg) : "—", "tempo médio de atendimento") + stat(urg, "urgentes em aberto") + '</div>'
        + barCard("Por categoria", countBy(list, function (t) { return t.cat; }))
        + barCard("Por departamento", countBy(list, depOf))
        + barCard("Por prioridade", countBy(list, function (t) { return t.prio; }))
        + barCard("Por técnico", countBy(list, function (t) { return t.tech || "(sem técnico)"; }))
        + barCard("Por mês", byMonth);
}
function csvCell(v) {
    v = String(v == null ? "" : v);
    if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
    return /[";\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}
function download(name, text, type) {
    var b = new Blob([text], { type: type }), a = document.createElement("a");
    a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function exportCsv() {
    var lines = [["Número", "Abertura", "Título", "Status", "Prioridade", "Categoria", "Solicitante", "Computador", "Departamento", "Técnico", "Início", "Término", "Duração (min)"].join(";")];
    S.tickets.filter(inPeriod).sort(function (a, b) { return a.num - b.num; }).forEach(function (t) {
        var u = user(t.userId);
        lines.push([t.num, dt(t.created), t.title, t.status, t.prio, t.cat, whoOf(t), (u && u.pc) || t.sPc, depOf(t), t.tech, dt(t.start || t.created), t.end ? dt(t.end) : "", t.end ? Math.round((t.end - (t.start || t.created)) / 60000) : ""].map(csvCell).join(";"));
    });
    download("chamados.csv", "\ufeff" + lines.join("\r\n"), "text/csv;charset=utf-8");
}
function exportJson() {
    var data = {
        gerado_em: new Date().toISOString(),
        usuarios: S.users.map(function (u) { return { id: u.id, nome: u.nome, pc: u.pc, login: u.login, memoria: u.mem, processador: u.cpu, departamento: u.dep, acesso_remoto: u.remoto, email: u.email }; }),
        chamados: S.tickets.map(function (t) {
            return {
                id: t.id, num: t.num, titulo: t.title, descricao: t.desc, status: t.status, prioridade: t.prio, categoria: t.cat, tecnico: t.tech,
                solicitante: whoOf(t), computador: t.sPc, departamento: depOf(t), inicio: iso(t.start || t.created), termino: t.end ? iso(t.end) : null, criado_em: iso(t.created),
                observacoes: t.notes.map(function (n) { return { quando: iso(n.t), autor: n.author, texto: n.text, sistema: n.sys, visivel_ao_solicitante: !!n.pub }; })
            };
        })
    };
    download("backup-chamados-" + new Date().toISOString().slice(0, 10) + ".json", JSON.stringify(data, null, 2), "application/json");
}

/* ----- histórico de ações ----- */
var AUD = { permissao: "Permissão alterada", inativar_conta: "Conta inativada", reativar_conta: "Conta reativada", excluir_conta: "Conta excluída", excluir_chamado: "Chamado excluído", excluir_maquina: "Máquina excluída", ver_senha: "Senha de máquina visualizada", ver_senha_email: "Senha de e-mail visualizada" };
async function loadAudit() { S.audit = chk(await sb.from("auditoria").select("*").order("criado_em", { ascending: false }).limit(300)) || []; }
function auditView() {
    var rows = (S.audit || []).map(function (a) {
        return '<div class="row" style="cursor:default"><div class="grow"><div class="t">' + esc(AUD[a.acao] || a.acao) + (a.alvo ? " · " + esc(a.alvo) : "") + '</div><small>' + esc(a.ator_email || "sistema") + " · " + dt(Date.parse(a.criado_em)) + (a.detalhe ? " · " + esc(a.detalhe) : "") + '</small></div></div>';
    }).join("");
    return '<div class="card"><h2>Histórico de ações (últimas 300)</h2>' + (rows || '<div class="empty">Nenhuma ação registrada ainda.</div>') + '</div>';
}

function portalDetail(t) {
    var pubs = (t.notes || []).filter(function (n) { return n.pub; });
    return '<button class="g" data-a="back">← Voltar</button>'
        + '<div class="card" style="margin-top:12px"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span class="num">' + pad(t.num) + '</span><h2 style="margin:0;flex:1">' + esc(t.title) + '</h2>' + pill(t.status) + '</div>'
        + '<p style="white-space:pre-wrap">' + esc(t.desc || "Sem descrição.") + '</p>'
        + '<small style="color:var(--mut)">Aberto em ' + dt(t.created) + (t.end ? " · encerrado em " + dt(t.end) : "") + '</small></div>'
        + '<div class="card"><h2>Respostas da equipe</h2>' + (pubs.length
            ? '<div class="tl">' + pubs.slice().reverse().map(function (n) { return '<div class="nt"><small>' + esc(n.author || "Equipe de TI") + " · " + dt(n.t) + '</small><p>' + esc(n.text) + '</p></div>'; }).join("") + '</div>'
            : '<div class="empty">Ainda sem respostas. A equipe de TI vai atualizar aqui.</div>') + '</div>';
}

/* ----- eventos ----- */
document.addEventListener("click", async function (e) {
    if (e.target.classList && e.target.classList.contains("th")) { $("ovi").src = e.target.src; $("ov").hidden = false; return; }
    var el = e.target.closest("[data-a]"); if (!el || el.tagName === "SELECT") return;
    var a = el.dataset.a, v = el.dataset.v; setWarn(""); if (a !== "sendt") sent = 0;
    if (["tab", "back", "open", "cancel", "newt"].indexOf(a) > -1) { pend = []; closing = null; form = null; uPrintData = ""; }

    if (a === "login") {
        loginNote = ""; $("lerr").textContent = "";
        var em = normEmail($("le").value), pw = $("lp").value;
        if (!em || !pw) { $("lerr").textContent = "Informe e-mail e senha."; return; }
        if (TURNSTILE_SITE_KEY && !captchaToken) { $("lerr").textContent = "Confirme a verificação de segurança."; return; }
        var lr = await sb.auth.signInWithPassword({ email: em, password: pw, options: capOpt() });
        resetCaptcha();
        if (lr.error) $("lerr").textContent = authMsg(lr.error.message);
        return;
    }
    if (a === "logout") {
        stopRealtime();
        sess = null; booted = false; loaded = false; resetState(); setWarn("");
        render();
        try { await sb.auth.signOut({ scope: "local" }); } catch (err) { }
        return;
    }
    if (a === "lmode") {
        loginMode = v;
        askUpdatePass = false;
        showUpdatePassForm = false;
        existingSignupEmail = "";
        render();
        return;
    }
    if (a === "open_upd_pw") {
        showUpdatePassForm = true;
        render();
        return;
    }
    if (a === "cancel_upd_pw") {
        askUpdatePass = false;
        showUpdatePassForm = false;
        render();
        return;
    }
    if (a === "signup") {
        var sn = $("sn").value.trim(), se = normEmail($("le").value), sp = $("lp").value, sp2 = $("lp2").value, er = $("lerr");
        askUpdatePass = false;
        showUpdatePassForm = false;
        existingSignupEmail = "";
        if (!sn || !se || !sp) { er.textContent = "Preencha nome, e-mail e senha."; return; }
        if (sp.length < 6) { er.textContent = "A senha precisa ter pelo menos 6 caracteres."; return; }
        if (sp !== sp2) { er.textContent = "As senhas não conferem."; return; }
        if (TURNSTILE_SITE_KEY && !captchaToken) { er.textContent = "Confirme a verificação de segurança."; return; }
        var sr = await sb.auth.signUp({ email: se, password: sp, options: Object.assign({ data: { nome: sn } }, capOpt()) });
        resetCaptcha();
        if (sr.error) {
            if (/already registered|already been registered|user already exists/i.test(sr.error.message || "")) {
                existingSignupEmail = se;
                askUpdatePass = true;
                render();
                return;
            }
            er.textContent = authMsg(sr.error.message);
            return;
        }
        if (sr.data && sr.data.user && sr.data.user.identities && sr.data.user.identities.length === 0) {
            existingSignupEmail = se; askUpdatePass = true; render(); return;
        }
        S.author = sn; try { localStorage.setItem("chamados_autor", sn); } catch (e2) { }
        if (!(sr.data && sr.data.session)) { loginMode = "in"; render(); $("lerr").style.color = "var(--s-resolvido)"; $("lerr").textContent = "Conta criada! Confirme o e-mail que enviamos e depois faça login."; }
        return;
    }
    if (a === "chgpw") {
        var oldPw = $("pw_old").value, newPw = $("pw_new").value, newPw2 = $("pw_new2").value, msg = $("pw_msg");
        msg.style.color = "#dc2626";
        if (!oldPw || !newPw || !newPw2) { msg.textContent = "Informe a senha antiga e repita a nova senha duas vezes."; return; }
        if (newPw.length < 6) { msg.textContent = "A nova senha precisa ter pelo menos 6 caracteres."; return; }
        if (newPw !== newPw2) { msg.textContent = "A nova senha e a confirmação não conferem."; return; }
        if (oldPw === newPw) { msg.textContent = "A nova senha deve ser diferente da senha antiga."; return; }
        var targetEmail = normEmail(el.dataset.em || (sess && sess.user && sess.user.email) || ($("le") && $("le").value) || existingSignupEmail);
        if (!targetEmail) { msg.textContent = "Informe o e-mail da conta."; return; }
        if (TURNSTILE_SITE_KEY && !(sess && normEmail(sess.user && sess.user.email) === targetEmail) && !captchaToken) { msg.textContent = "Confirme a verificação de segurança."; return; }

        await act(async function () {
            if (!sess || normEmail(sess.user && sess.user.email) !== targetEmail) {
                var reauth = await sb.auth.signInWithPassword({ email: targetEmail, password: oldPw, options: capOpt() });
                if (reauth.error) throw new Error(authMsg(reauth.error.message) || "Senha antiga incorreta.");
            } else {
                var checkOld = await sb.auth.signInWithPassword({ email: targetEmail, password: oldPw, options: capOpt() });
                if (checkOld.error) throw new Error("Senha antiga incorreta.");
            }
            var up = await sb.auth.updateUser({ password: newPw });
            if (up.error) throw up.error;
            askUpdatePass = false;
            showUpdatePassForm = false;
            existingSignupEmail = "";
            if ($("pw_old")) $("pw_old").value = "";
            if ($("pw_new")) $("pw_new").value = "";
            if ($("pw_new2")) $("pw_new2").value = "";
            render();
            if ($("pw_msg")) {
                $("pw_msg").style.color = "var(--s-resolvido)";
                $("pw_msg").textContent = "Senha atualizada com sucesso.";
            }
        });
        return;
    }
    if (a === "recpw") {
        var recEm = normEmail(el.dataset.em || existingSignupEmail || (sess && sess.user && sess.user.email) || ($("le") && $("le").value));
        if (!recEm) { setWarn("Informe o e-mail para enviar a recuperação de senha."); return; }
        if (TURNSTILE_SITE_KEY && !captchaToken) { setWarn("Confirme a verificação de segurança."); return; }
        await act(async function () {
            var res = await sb.auth.resetPasswordForEmail(recEm, { redirectTo: window.location.origin + (window.location.pathname === "/" ? "" : window.location.pathname), captchaToken: captchaToken || undefined });
            resetCaptcha();
            if (res.error) throw res.error;
            setWarn("E-mail de recuperação enviado para " + recEm + ".");
        });
        return;
    }
    if (a === "refresh") { await act(reload); if (isShared()) scheduleLocalValidation(true); return; }
    if (a === "notif") { try { await Notification.requestPermission(); } catch (err) { } render(); return; }
    if (a === "export_csv") { exportCsv(); return; }
    if (a === "export_json") { exportJson(); return; }
    if (a === "rp_clear") { f.rf = ""; f.rt = ""; render(); return; }
    if (a === "rmimg") { pend.splice(+v, 1); pvRender(); return; }
    if (a === "rmuprint") {
        if (form && form.u) form.clearPrint = true;
        setUPrint("");
        return;
    }
    if (a === "tgl") { var inp = $("us"); inp.type = inp.type === "password" ? "text" : "password"; el.textContent = inp.type === "password" ? "mostrar" : "ocultar"; return; }
    if (a === "pw") {
        var uu = user(v);
        if (!uu) return;

        if (uu._pwOpen) {
            uu._pwOpen = false;
            render();
            return;
        }

        if (uu.hasVault || uu.senha_id) {
            await act(async function () {
                var r = await sb.rpc("ver_senha_maquina", { p_id: v });
                var val = chk(r);
                uu.senha = val == null ? "" : String(val);
                uu._pwOpen = true;
            });
        } else {
            uu._pwOpen = true;
            render();
        }
        return;
    }
    if (a === "tgle") { var inpE = $("ues"); inpE.type = inpE.type === "password" ? "text" : "password"; el.textContent = inpE.type === "password" ? "mostrar" : "ocultar"; return; }
    if (a === "pwe") {
        var ue = user(v);
        if (!ue) return;
        if (ue._pweOpen) { ue._pweOpen = false; ue.emailSenha = ""; render(); return; }
        if (ue.emailHasVault) {
            await act(async function () {
                var rE = await sb.rpc("ver_senha_email", { p_id: v });
                var valE = chk(rE);
                ue.emailSenha = valE == null ? "" : String(valE);
                ue._pweOpen = true;
            });
        }
        return;
    }
    if (a === "now") { $("ce").value = lv(Date.now()); return; }
    if (a === "doclose") { await doClose(); return; }
    if (a === "cancelclose") { closing = null; render(); return; }

    if (a === "sendt") {
        var gn = $("gn").value.trim(), gp = $("gp").value.trim(), gt = $("gt").value.trim();
        if (!gn || !gt) { setWarn("Preencha seu nome e o título."); (!gn ? $("gn") : $("gt")).focus(); return; }
        var gd = $("gd").value.trim(), gc = $("gc").value, gpr = $("gpr").value, gds = $("gdesc").value.trim(), gim = pend.slice();
        await act(async function () {
            var infoExtra = [gp, gd].filter(Boolean).join(", ");
            var nowMs = Date.now(); var t = { id: uuid(), num: 0, title: gt, desc: gds, userId: null, cat: gc, prio: gpr, status: "Aberto", tech: "", start: null, end: null, created: nowMs, updated: nowMs, sNome: gn, sPc: gp, sDep: gd, notes: [], _q: [], _new: true };
            var n = log(t, "Chamado aberto por " + gn + (infoExtra ? " (" + infoExtra + ")" : "") + ".");
            if (gim.length) { n.files = gim; n.imgs = gim; }
            var falha = "";
            try { await persist(t); }
            catch (e) { if (t._new) throw e; falha = (e && e.message) || String(e); }
            S.tickets.unshift(t); pend = []; sent = t.num; dropDraft = true;
            if (falha) setWarn("Chamado " + pad(t.num) + " aberto, mas não foi possível enviar a descrição extra ou o print (" + falha + "). Não abra de novo.");
            if (isShared()) {
                pushLocal({ id: t.id, n: t.num, t: gt, d: t.created });
                localValidatedAt = Date.now();
            }
        });
        return;
    }
    if (a === "savet") {
        var ti = $("ft").value.trim(); if (!ti) { $("ft").focus(); return; }
        var userId = $("fu").value, desc = $("fd").value.trim(), cat = $("fc").value, prio = $("fp").value, imgs = pend.slice();
        await act(async function () {
            var nowSav = Date.now(); var t = { id: uuid(), num: 0, title: ti, desc: desc, userId: userId, cat: cat, prio: prio, status: "Aberto", tech: "", start: null, end: null, created: nowSav, updated: nowSav, notes: [], _q: [], _new: true };
            var us = user(userId) || {};
            var n = log(t, "Chamado aberto por " + us.nome + " (" + us.pc + ").");
            if (imgs.length) { n.files = imgs; n.imgs = imgs; }
            await persist(t);
            S.tickets.unshift(t); pend = []; form = null; dropDraft = true;
        });
        return;
    }
    if (a === "note") {
        var tx = $("nt").value.trim(), au = $("na").value.trim();
        if (!tx || !au) { (tx ? $("na") : $("nt")).focus(); return; }
        var imgs2 = pend.slice(), t3 = tk(sel), pubN = !!($("np") && $("np").checked);
        await act(async function () {
            S.author = au; try { localStorage.setItem("chamados_autor", au); } catch (e) { }
            var n = log(t3, tx, au, pubN);

            if (imgs2.length) { n.files = imgs2; n.imgs = imgs2; }
            await persist(t3); pend = []; dropDraft = true;
        }, true);
        return;
    }
    if (a === "saveu") {
        var nm = $("un").value.trim(), pc = $("up").value.trim();
        if (!nm || !pc) { (pc ? $("un") : $("up")).focus(); setWarn("Preencha 'Nome do computador' e 'Quem usa'."); return; }
        var rawSenha = $("us").value;
        var rawEmailSenha = $("ues") ? $("ues").value : "", rmEmailPw = !!($("uesd") && $("uesd").checked), emailVal = $("uem") ? $("uem").value.trim() : "";
        if (emailVal && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal)) { setWarn("E-mail inválido. Confira o endereço."); $("uem").focus(); return; }
        var d = {
            nome: nm,
            pc: pc,
            login: $("ul").value.trim(),
            senha: rawSenha,
            mem: $("um").value.trim(),
            cpu: $("uc").value.trim(),
            dep: $("ud").value.trim(),
            remoto: $("ur").value.trim(),
            email: emailVal
        };
        var editing = form && form.u ? user(form.u) : null;
        var clearPrint = !!(form && form.clearPrint);
        var id = editing ? editing.id : uuid();
        await act(async function () {
            var printCaminho = editing ? (editing.printCaminho || null) : null;
            var printUrl = editing ? (editing.printUrl || "") : "";
            if (uPrintData) {
                var blob = await (await fetch(uPrintData)).blob();
                var path = "usuarios/" + id + ".jpg";
                var up = await sb.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: true });
                if (up.error) throw new Error(authMsg(up.error.message));
                delete urlCache[path];
                printCaminho = path;
                printUrl = uPrintData;
            } else if (clearPrint) {
                printCaminho = null;
                printUrl = "";
            }

            var savedRow = chk(await sb.from("usuarios").upsert({
                id: id,
                nome: d.nome,
                pc: d.pc,
                usuario_login: d.login || null,
                memoria: d.mem || null,
                processador: d.cpu || null,
                departamento: d.dep || null,
                acesso_remoto: d.remoto || null,
                email_usuario: d.email || null,
                print_caminho: printCaminho
            }).select("ordem_cadastro, senha_id, email_senha_id").single());

            d.ordem = savedRow && savedRow.ordem_cadastro != null
                ? Number(savedRow.ordem_cadastro)
                : (editing ? editing.ordem : (S.users.reduce(function (m, item) { return Math.max(m, item.ordem || 0); }, 0) + 1));

            if (clearPrint && !printCaminho && editing && editing.printCaminho) {
                delete urlCache[editing.printCaminho];
                try { await sb.storage.from(BUCKET).remove([editing.printCaminho]); } catch (e) { }
            }

            var sid = savedRow && savedRow.senha_id ? savedRow.senha_id : (editing ? editing.senha_id : null);
            if (rawSenha) {
                var rpcSid = chk(await sb.rpc("salvar_senha_maquina", { p_id: id, p_senha: rawSenha }));
                if (typeof rpcSid === "string" && rpcSid) sid = rpcSid;
            }
            d.senha_id = sid || null;
            d.hasVault = !!d.senha_id;
            var esid = savedRow && savedRow.email_senha_id ? savedRow.email_senha_id : (editing ? editing.email_senha_id : null);
            if (rmEmailPw) {
                chk(await sb.rpc("salvar_senha_email", { p_id: id, p_senha: "" }));
                esid = null;
            } else if (rawEmailSenha) {
                var rpcE = chk(await sb.rpc("salvar_senha_email", { p_id: id, p_senha: rawEmailSenha }));
                if (typeof rpcE === "string" && rpcE) esid = rpcE;
            }
            d.email_senha_id = esid || null; d.emailHasVault = !!d.email_senha_id; d.emailSenha = ""; d._pweOpen = false;
            d.senha = rawSenha || (editing ? editing.senha : "");
            d.printCaminho = printCaminho || "";
            d.printUrl = printUrl;
            if (editing) Object.assign(editing, d);
            else {
                var nextIdx = S.users.reduce(function (m, item) { return Math.max(m, item._idx || 0); }, -1) + 1;
                S.users.push(Object.assign({ id: id, _idx: nextIdx, ordem: d.ordem }, d));
            }
            uPrintData = "";
            form = null; dropDraft = true;
        }, true);
        return;
    }
    if (a === "delu") {
        if (role !== "admin") { setWarn("Apenas administradores podem excluir usuários."); return; }
        if (form && form.del === v) {
            await act(async function () {
                var duPrint = (user(v) || {}).printCaminho;
                chk(await sb.from("usuarios").delete().eq("id", v));
                try { if (duPrint) await sb.storage.from(BUCKET).remove([duPrint]); } catch (e) { }
                S.users = S.users.filter(function (u) { return u.id !== v; });
                S.tickets.forEach(function (t) {
                    if (t.userId === v) t.userId = null;
                });
                form = null;
            }, true);
            return;
        }
        form = { del: v };
        render();
        return;
    }
    else if (a === "deltk") {
        if (role !== "admin") { setWarn("Apenas administradores podem excluir chamados."); return; }
        if (form && form.deltk === v) {
            await act(async function () {
                chk(await sb.from("chamados").delete().eq("id", v));
                try {
                    var lf = await sb.storage.from(BUCKET).list(v, { limit: 1000 });
                    if (lf.data && lf.data.length) await sb.storage.from(BUCKET).remove(lf.data.map(function (x) { return v + "/" + x.name; }));
                } catch (e) { }
                S.tickets = S.tickets.filter(function (item) { return item.id !== v; });
                if (sel === v) sel = null;
                form = null;
            });
            return;
        }
        form = { deltk: v };
    }
    else if (a === "mkadm") {
        if (role !== "admin") return;
        var mem = normEmail($("em_new").value);
        if (!mem || mem.indexOf("@") < 1) { setWarn("Informe um e-mail válido."); return; }
        var acc = S.emails.find(function (x) { return x.email === mem; });
        if (!acc) { setWarn("Nenhuma conta com esse e-mail. A pessoa precisa criar a conta antes (botão “Criar conta” na tela de entrada)."); return; }
        if (mem === normEmail(DEFAULT_EMAIL)) { setWarn("Esta é a conta compartilhada de abertura de chamados. Não dê permissão de ADM a ela."); return; }
        if (acc.papel === "admin") { setWarn("Esse e-mail já é administrador."); return; }
        await act(async function () {
            chk(await sb.from("perfis").update({ papel: "admin", ativo: true }).eq("id", acc.id));
            acc.papel = "admin"; acc.ativo = true;
        }, true);
        return;
    }
    if (a === "saverec") {
        var p1 = $("rec_new").value, p2 = $("rec_new2").value, rm = $("rec_msg");
        rm.style.color = "#dc2626";
        if (!p1 || !p2) { rm.textContent = "Preencha a nova senha duas vezes."; return; }
        if (p1.length < 6) { rm.textContent = "A senha precisa ter pelo menos 6 caracteres."; return; }
        if (p1 !== p2) { rm.textContent = "As senhas não conferem."; return; }
        await act(async function () {
            var up = await sb.auth.updateUser({ password: p1 });
            if (up.error) throw up.error;
            recoveryMode = false;
            if (window.history && history.replaceState) history.replaceState(null, "", window.location.pathname);
            setWarn("Senha redefinida com sucesso! Você já pode usar o sistema.");
            await reload();
        });
        return;
    }
    else if (a === "toggrole") {
        if (role !== "admin") return;
        var ar = S.emails.find(function (x) { return x.id === v; });
        if (!ar || v === (sess && sess.user.id)) return;
        var nrole = ar.papel === "admin" ? "usuario" : "admin";
        if (nrole === "admin" && ar.email === normEmail(DEFAULT_EMAIL)) { setWarn("Esta é a conta compartilhada. Não dê permissão de ADM a ela."); return; }
        await act(async function () {
            chk(await sb.from("perfis").update({ papel: nrole }).eq("id", v));
            ar.papel = nrole;
        }, true);
        return;
    }
    else if (a === "toggativo") {
        if (role !== "admin") return;
        var at = S.emails.find(function (x) { return x.id === v; });
        if (!at || v === (sess && sess.user.id)) return;
        var nat = !at.ativo;
        await act(async function () {
            chk(await sb.from("perfis").update({ ativo: nat }).eq("id", v));
            at.ativo = nat;
        }, true);
        return;
    }
    else if (a === "delemail") {
        if (role !== "admin") return;
        var dc = S.emails.find(function (x) { return x.id === v; });
        if (!dc || v === (sess && sess.user.id)) return;
        var dn = S.tickets.filter(function (t) { return t.owner === v; }).length;
        if (dn > 0) {
            form = null;
            setWarn("Esta conta abriu " + dn + " chamado(s). Exclua os chamados antes (dentro de cada chamado) ou use “Inativar” para manter o histórico.");
            render(); return;
        }
        if (form && form.delem === v) {
            await act(async function () {
                chk(await sb.rpc("admin_excluir_conta", { uid: v }));
                S.emails = S.emails.filter(function (x) { return x.id !== v; });
                form = null;
            }, true);
            return;
        }
        form = { delem: v };
    }
    else if (a === "tab") { view = v; sel = null; form = null; rowLimit = 10; if (v === "audit") { await act(loadAudit); return; } }
    else if (a === "newt") { form = "t"; }
    else if (a === "cancel") { form = null; }
    else if (a === "fst") { f.st = v; rowLimit = 10; }
    else if (a === "open") { sel = v; }
    else if (a === "back") { sel = null; rowLimit = 10; }
    else if (a === "editu") { uPrintData = ""; form = { u: v }; render(); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    else if (a === "more_rows") { rowLimit += 10; rows(); return; }
    render();
});

document.addEventListener("change", async function (e) {
    var el = e.target;
    if (el.dataset.a === "chg") {
        var t = tk(sel), k = el.dataset.k, val = el.value;
        if (k === "status" && CL.indexOf(val) > -1 && CL.indexOf(t.status) < 0) { closing = { id: t.id, to: val }; render(); return; }
        if (t[k] === val) return;
        await act(async function () {
            var oldVal = t[k];
            t[k] = val;
            if (k === "status") {
                if (val === "Em andamento" && !t.start) {
                    t.start = Date.now();
                    log(t, "Hora de início definida para " + dt(t.start) + " ao mudar para “Em andamento”.");
                } else if (CL.indexOf(val) < 0 && t.end) {
                    t.end = null;
                    log(t, "Chamado reaberto: hora de término removida.");
                }
            }
            var lbl = { status: "Status", prio: "Prioridade", cat: "Categoria" }[k];
            log(t, lbl + " alterado de “" + oldVal + "” para “" + val + "”.");
            await persist(t);
        }, true);
    }
    else if (el.dataset.a === "link") {
        var tl = tk(sel), mu = user(el.value); if (!tl || !mu) return;
        await act(async function () { log(tl, "Vinculado à máquina cadastrada: " + mu.nome + " (" + mu.pc + ")."); tl.userId = mu.id; await persist(tl); }, true);
    }
    else if (el.id === "rp_from" || el.id === "rp_to") { if (el.id === "rp_from") f.rf = el.value; else f.rt = el.value; render(); }
    else if (el.id === "fi") { Array.prototype.forEach.call(el.files, addImg); el.value = ""; }
    else if (el.id === "ufi") { if (el.files && el.files[0]) handleUserPrintFile(el.files[0]); el.value = ""; }
    else if (el.id === "cr" || el.id === "st" || el.id === "en") { await timeChange(el); }
    else if (el.id === "tec") {
        var t2 = tk(sel), nv = el.value.trim();
        if ((t2.tech || "") !== nv) await act(async function () { log(t2, "Técnico responsável: " + (nv || "nenhum") + "."); t2.tech = nv; await persist(t2); }, true);
    }
    else if (el.id === "usort") {
        uf.sort = el.value;
        userRows();
    }
});

document.addEventListener("input", function (e) {
    if (e.target.id === "q") { f.q = e.target.value; rowLimit = 10; rows(); }
    else if (e.target.id === "uq") { uf.q = e.target.value; userRows(); }
});
document.addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.target.id === "le" || e.target.id === "lp" || e.target.id === "lp2" || e.target.id === "sn")) { var b = document.querySelector('[data-a="login"],[data-a="signup"]'); if (b) b.click(); } });
document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") $("ov").hidden = true;
    var el = e.target;
    if ((e.key === "Enter" || e.key === " ") && el.getAttribute && el.getAttribute("role") === "button" && el.dataset.a) { e.preventDefault(); el.click(); }
});
document.addEventListener("paste", function (e) {
    var it = (e.clipboardData || {}).items || [];
    if ($("uprint_box")) {
        for (var i = 0; i < it.length; i++) {
            if (it[i].type && it[i].type.indexOf("image/") === 0) {
                handleUserPrintFile(it[i].getAsFile());
                e.preventDefault();
                return;
            }
        }
    }
    if (!$("pv")) return;
    for (var j = 0; j < it.length; j++) {
        if (it[j].type && it[j].type.indexOf("image/") === 0) {
            addImg(it[j].getAsFile());
            e.preventDefault();
        }
    }
});

/* ----- inicialização e login ----- */
function resetState() {
    S.users = []; S.tickets = []; S.emails = []; S.audit = []; sel = null; form = null; closing = null; pend = []; uPrintData = "";
    urlCache = {}; sent = 0; view = "tickets"; rowLimit = 10; f = { q: "", st: "" }; uf.q = ""; dropDraft = true; news = 0; document.title = "Central de Chamados";
}
function boot() { booted = true; var m = sess && sess.user && sess.user.user_metadata; if (!S.author && m && m.nome) S.author = m.nome; act(reload); }
sb.auth.onAuthStateChange(function (ev, s) {
    if (ev === "PASSWORD_RECOVERY") {
        sess = s;
        recoveryMode = true;
        render();
        return;
    }
    if (ev === "SIGNED_OUT") {
        stopRealtime();
        sess = null; booted = false; loaded = false; recoveryMode = false;
        resetState(); setWarn(""); render();
    }
    else if (ev === "SIGNED_IN" && s && !booted && !recoveryMode) { sess = s; setTimeout(boot, 0); }
    else if (s) { sess = s; }
});
sb.auth.getSession().then(function (r) {
    sess = r.data && r.data.session;
    if (sess && !booted) boot(); else render();
});
/* ----- setas de rolagem horizontal do menu ----- */
function updateNavArrows() {
    var nav = $("nav"), prev = $("navPrev"), next = $("navNext");
    if (!nav || !prev || !next) return;
    var overflow = nav.scrollWidth > nav.clientWidth + 2;
    prev.classList.toggle("show", overflow && nav.scrollLeft > 2);
    next.classList.toggle("show", overflow && nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 2);
}

(function bindNavScroll() {
    var nav = $("nav"), prev = $("navPrev"), next = $("navNext");
    if (prev) prev.addEventListener("click", function () { nav.scrollBy({ left: -180, behavior: "smooth" }); });
    if (next) next.addEventListener("click", function () { nav.scrollBy({ left: 180, behavior: "smooth" }); });
    if (nav) nav.addEventListener("scroll", updateNavArrows);
    window.addEventListener("resize", updateNavArrows);
})();

render();
