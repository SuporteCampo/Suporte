/* ===== CONFIGURAÇÃO DO SUPABASE ===== */
var SUPA_URL = "https://pbevykhqcruyewfovaui.supabase.co";
var SUPA_KEY = "sb_publishable_b0NJqQAgStkEfV3nFS0hhg_o2uOCQLy";
var BUCKET = "prints";
var DEFAULT_EMAIL = "chamados@gmail.com";
var DEFAULT_PASS = "123456";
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
function pill(s) { return '<span class="pill" style="color:var(--' + sk(s) + ')">' + s + '</span>'; }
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
async function fetchAll(tb) {
    var out = [], i = 0;
    for (; ;) {
        var r = await sb.from(tb).select("*").order("id").range(i, i + 999);
        var d = chk(r) || [];
        out = out.concat(d);
        if (d.length < 1000) return out;
        i += 1000;
    }
}

async function reload() {
    var pf = await sb.from("perfis").select("papel,ativo").eq("id", sess.user.id).maybeSingle();
    if (pf.error) throw pf.error;
    if (pf.data && pf.data.ativo === false) {
        try { await sb.auth.signOut({ scope: "local" }); } catch (e) { }
        sess = null; booted = false; loaded = false;
        loginNote = "Esta conta está inativa. Fale com o administrador.";
        throw new Error("Esta conta está inativa. Fale com o administrador.");
    }
    role = (pf.data && pf.data.papel) || "usuario";
    var adm = role === "admin";
    var us = adm ? await fetchAll("usuarios") : [];
    var cs = await fetchAll("chamados");
    var ob = adm ? await fetchAll("observacoes") : [];
    var an = adm ? await fetchAll("anexos") : [];
    var pl = adm ? await fetchAll("perfis") : [];

    var paths = an.map(function (a) { return a.caminho; });
    us.forEach(function (u) { if (u.print_caminho) paths.push(u.print_caminho); });
    var urls = {};
    if (paths.length) {
        var r = await sb.storage.from(BUCKET).createSignedUrls(paths, 3600);
        if (r.error) throw r.error;
        (r.data || []).forEach(function (x) { if (x.signedUrl) urls[x.path] = x.signedUrl; });
    }
    var byObs = {};
    an.forEach(function (a) { if (urls[a.caminho]) (byObs[a.observacao_id] = byObs[a.observacao_id] || []).push(urls[a.caminho]); });
    var T = {};
    var tickets = cs.map(function (c) {
        var t = { id: c.id, num: c.num, title: c.titulo, desc: c.descricao || "", userId: c.usuario_id, cat: c.categoria, prio: c.prioridade, status: c.status, tech: c.tecnico || "", start: Date.parse(c.inicio), end: c.termino ? Date.parse(c.termino) : null, created: Date.parse(c.criado_em), updated: Date.parse(c.atualizado_em), sNome: c.solicitante_nome || "", sPc: c.solicitante_pc || "", sDep: c.solicitante_dep || "", owner: c.aberto_por || "", notes: [], _q: [] };
        T[c.id] = t; return t;
    });
    ob.forEach(function (o) { var t = T[o.chamado_id]; if (t) t.notes.push({ id: o.id, t: Date.parse(o.criado_em), text: o.texto, author: o.autor || "", sys: !!o.sistema, imgs: byObs[o.id] || [], files: [] }); });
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
}

async function persist(t) {
    var row = { titulo: t.title, descricao: t.desc || null, usuario_id: t.userId, categoria: t.cat, prioridade: t.prio, status: t.status, tecnico: t.tech || null, inicio: iso(t.start || t.created), termino: t.end ? iso(t.end) : null, atualizado_em: iso(t.updated), solicitante_nome: t.sNome || null, solicitante_pc: t.sPc || null, solicitante_dep: t.sDep || null };
    if (t._new) {
        row.id = t.id; row.criado_em = iso(t.created); row.aberto_por = sess.user.id;
        var r = await sb.from("chamados").insert(row).select("num").single();
        t.num = chk(r).num; t._new = false;
    } else chk(await sb.from("chamados").update(row).eq("id", t.id));
    var q = (t._q || []).slice();
    for (var i = 0; i < q.length; i++) {
        var n = q[i];
        var ob1 = { id: n.id, chamado_id: t.id, autor: n.author || null, texto: n.text, sistema: n.sys, criado_em: iso(n.t) };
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

function log(t, text, author) {
    var n = { id: uuid(), t: Date.now(), text: text, author: author || "", sys: !author, imgs: [], files: [] };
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
    if (el.id === "st") {
        if (t.end && ms >= t.end) { setWarn("O início precisa ser antes do término."); render(); return; }
        await act(async function () { log(t, "Hora de início ajustada de " + dt(st) + " para " + dt(ms) + "."); t.start = ms; await persist(t); }, true);
    } else {
        if (ms <= st) { setWarn("O término precisa ser depois do início."); render(); return; }
        if (ms > Date.now() + 6e4) { setWarn("O término não pode estar no futuro."); render(); return; }
        await act(async function () { log(t, "Hora de término ajustada para " + dt(ms) + "."); t.end = ms; await persist(t); }, true);
    }
}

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
function render() {
    $("nav").innerHTML = sess
        ? (role === "admin" ? [["tickets", "Chamados"], ["users", "Usuários"], ["emails", "E-mails"]] : []).map(function (x) {
            return '<button data-a="tab" data-v="' + x[0] + '" class="' + (view === x[0] ? "on" : "") + '">' + x[1] + '</button>';
        }).join("") + '<button data-a="refresh" title="Atualizar">↻</button><small>' + esc(sess.user && sess.user.email) + '</small><button data-a="logout">Sair</button>'
        : "";
    if (recoveryMode) {
        $("app").innerHTML = recoveryView();
        return;
    }
    if (!sess) { $("app").innerHTML = loginView(); return; }
    if (!loaded) { $("app").innerHTML = '<div class="card empty">Carregando…<br><br><button class="g" data-a="refresh">Tentar novamente</button></div>'; return; }
    if (role !== "admin") { $("app").innerHTML = portalView(); return; }
    if (view === "users") { $("app").innerHTML = usersView(); userRows(); }
    else if (view === "emails") $("app").innerHTML = emailsView();
    else $("app").innerHTML = (sel && tk(sel) ? detail(tk(sel)) : listView());
    if (view === "tickets" && !(sel && tk(sel))) rows();
}
function listView() {
    var c = {}; ST.forEach(function (s) { c[s] = S.tickets.filter(function (t) { return t.status === s; }).length; });
    var h = '<div class="card"><div class="bar"><input id="q" placeholder="Buscar por título, usuário, PC ou número…" value="' + esc(f.q) + '"><button class="b" data-a="newt">+ Novo chamado</button></div>';
    h += '<div class="chips"><span class="chip ' + (f.st ? "" : "on") + '" data-a="fst" data-v="">Todos (' + S.tickets.length + ')</span>' + ST.map(function (s) { return '<span class="chip ' + (f.st === s ? "on" : "") + '" data-a="fst" data-v="' + s + '">' + s + ' (' + c[s] + ')</span>'; }).join("") + '</div>';
    if (form === "t") h += ticketForm();
    return h + '<div id="rows"></div></div>';
}
function ticketForm() {
    if (!S.users.length) return '<div class="card empty">Cadastre pelo menos um usuário antes de abrir um chamado. <br><br><button class="b" data-a="tab" data-v="users">Ir para Usuários</button></div>';
    return '<div class="card"><h2>Novo chamado</h2><div class="grid"><div><label>Usuário solicitante</label><select id="fu">' + S.users.map(function (u) { return '<option value="' + u.id + '">' + esc(u.nome) + " — " + esc(u.pc) + '</option>'; }).join("") + '</select></div><div><label>Categoria</label><select id="fc">' + opts(CAT) + '</select></div><div><label>Prioridade</label><select id="fp">' + opts(PR, "Média") + '</select></div><div><label>Início do atendimento</label><input type="datetime-local" id="fs" value="' + lv(Date.now()) + '"></div></div><div style="margin-bottom:10px"><label>Título</label><input id="ft" style="width:100%;box-sizing:border-box"></div><div style="margin-bottom:10px"><label>Descrição do problema</label><textarea id="fd"></textarea>' + attachBox() + '</div><button class="b" data-a="savet">Abrir chamado</button> <button class="g" data-a="cancel">Cancelar</button></div>';
}

function rows() {
    var terms = String(f.q || "").toLowerCase().trim().split(/\s+/).filter(Boolean);
    var filtered = S.tickets.filter(function (t) {
        if (f.st && t.status !== f.st) return false;
        if (!terms.length) return true;
        var u = user(t.userId) || {};
        var obsList = (t.notes || []).filter(function (n) { return !n.sys && n.text; });
        var firstObs = obsList.length ? (obsList[0].text || "") : "";
        var hay = (pad(t.num) + " " + (t.title || "") + " " + (u.nome || "") + " " + (u.pc || "") + " " + firstObs).toLowerCase();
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
        return '<div class="row" data-a="open" data-v="' + t.id + '">'
            + '<span class="num">' + pad(t.num) + '</span>'
            + '<div class="grow">'
            + '<div class="t">' + esc(t.title) + '</div>'
            + obsHtml
            + '<small>' + esc(u.nome) + " · " + esc(u.pc) + " · " + esc(t.cat) + " · " + dt(t.end || t.updated) + (t.end ? " · ⏱ " + dur(t.start || t.created, t.end) : "") + '</small>'
            + '</div>'
            + '<span class="pr ' + t.prio + '">' + t.prio + '</span>'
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
    h += '<div><label>Técnico responsável</label><input id="tec" value="' + esc(t.tech || "") + '" placeholder="Quem está atendendo"></div><div><label>Início do atendimento</label><input type="datetime-local" id="st" value="' + lv(t.start || t.created) + '"></div><div><label>Término</label><input type="datetime-local" id="en" value="' + (t.end ? lv(t.end) : "") + '"' + (CL.indexOf(t.status) < 0 ? " disabled" : "") + '></div><div><label>Tempo de atendimento</label><div style="padding:8px 0;font-weight:600">' + (t.end ? dur(t.start || t.created, t.end) : CL.indexOf(t.status) > -1 ? "término não informado" : "em andamento: " + dur(t.start || t.created, Date.now())) + '</div></div></div>';
    h += '<p style="color:var(--mut);font-size:13px;margin:0 0 8px">⏱ Para marcar como Resolvido ou Fechado é obrigatório informar a hora de início e a hora de término.</p><small style="color:var(--mut)">👤 ' + esc(u.nome) + " · 💻 " + esc(u.pc) + (u.dep ? " · 🏢 " + esc(u.dep) : "") + (u.remoto ? " · 🖥️ Remoto: " + esc(u.remoto) : "") + (u.mem || u.cpu ? " · 🖥 " + esc([u.mem, u.cpu].filter(Boolean).join(" / ")) : "") + " · aberto em " + dt(t.created) + '</small>' + (!t.userId && S.users.length ? '<div style="margin-top:10px;max-width:360px"><label>Vincular à máquina cadastrada</label><select data-a="link"><option value="">Selecione…</option>' + S.users.map(function (x) { return '<option value="' + x.id + '">' + esc(x.nome) + " — " + esc(x.pc) + '</option>'; }).join("") + '</select></div>' : "") + '</div>';
    h += '<div class="card"><h2>Observações</h2><div class="tl">' + t.notes.slice().reverse().map(function (n) { return '<div class="nt ' + (n.sys ? "sys" : "") + '"><small>' + esc(n.author || "Sistema") + " · " + dt(n.t) + '</small><p>' + esc(n.text) + '</p>' + imgsHtml(n.imgs) + '</div>'; }).join("") + '</div>';
    h += '<hr style="border:0;border-top:1px solid var(--bd);margin:14px 0"><div class="bar"><input id="na" style="flex:0 1 220px" placeholder="Seu nome" value="' + esc(S.author || "") + '"></div><textarea id="nt" placeholder="Escreva uma observação sobre o atendimento…"></textarea>' + attachBox() + '<div style="margin-top:8px"><button class="b" data-a="note">Adicionar observação</button></div></div>';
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
        var hay = normBusca((u.nome || "") + " " + (u.pc || "") + " " + (u.login || ""));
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
        + '<input id="uq" placeholder="Buscar por nome de usuário, computador ou quem usa…" value="' + esc(uf.q) + '" style="flex:1;min-width:220px">'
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
function portalView() {
    var mine = S.tickets.slice().sort(function (a, b) { return b.created - a.created; });
    return (sent ? '<div class="card" style="border-color:var(--s-resolvido)">✅ Chamado <b>' + pad(sent) + '</b> aberto! A equipe de TI vai atender em breve.</div>' : '')
        + '<div class="card"><h2>Abrir chamado</h2><div class="grid">'
        + fi("Seu nome *", "gn", "", "Seu nome") + fi("Nome do computador", "gp", "", "ex.: PC-FINANCEIRO-02 (opcional)") + fi("Departamento", "gd", "")
        + '<div><label>Categoria</label><select id="gc">' + opts(CAT) + '</select></div><div><label>Prioridade</label><select id="gpr">' + opts(PR, "Média") + '</select></div></div>'
        + '<div style="margin-bottom:10px"><label>Título *</label><input id="gt" style="width:100%;box-sizing:border-box" placeholder="Resuma o problema"></div>'
        + '<div style="margin-bottom:10px"><label>Descrição do problema</label><textarea id="gdesc"></textarea>' + attachBox() + '</div><button class="b" data-a="sendt">Abrir chamado</button></div>'
        + '<div class="card"><h2>Meus chamados (' + mine.length + ')</h2>' + (mine.length ? mine.map(function (t) { return '<div class="row" style="cursor:default"><span class="num">' + pad(t.num) + '</span><div class="grow"><div class="t">' + esc(t.title) + '</div><small>' + dt(t.created) + '</small></div>' + pill(t.status) + '</div>'; }).join("") : '<div class="empty">Você ainda não abriu chamados.</div>') + '</div>';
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
        var lr = await sb.auth.signInWithPassword({ email: em, password: pw });
        if (lr.error) $("lerr").textContent = authMsg(lr.error.message);
        return;
    }
    if (a === "logout") {
        try { await sb.auth.signOut({ scope: "local" }); } catch (err) { }
        sess = null; booted = false; loaded = false; S.users = []; S.tickets = []; S.emails = []; sel = null; form = null; uPrintData = ""; setWarn("");
        render();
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
        var sr = await sb.auth.signUp({ email: se, password: sp, options: { data: { nome: sn } } });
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

        await act(async function () {
            if (!sess || normEmail(sess.user && sess.user.email) !== targetEmail) {
                var reauth = await sb.auth.signInWithPassword({ email: targetEmail, password: oldPw });
                if (reauth.error) throw new Error(authMsg(reauth.error.message) || "Senha antiga incorreta.");
            } else {
                var checkOld = await sb.auth.signInWithPassword({ email: targetEmail, password: oldPw });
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
        await act(async function () {
            var res = await sb.auth.resetPasswordForEmail(recEm, { redirectTo: window.location.origin });
            if (res.error) throw res.error;
            setWarn("E-mail de recuperação enviado para " + recEm + ".");
        });
        return;
    }
    if (a === "refresh") { await act(reload); return; }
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
    if (a === "now") { $("ce").value = lv(Date.now()); return; }
    if (a === "doclose") { await doClose(); return; }
    if (a === "cancelclose") { closing = null; render(); return; }

    if (a === "sendt") {
        var gn = $("gn").value.trim(), gp = $("gp").value.trim(), gt = $("gt").value.trim();
        if (!gn || !gt) { setWarn("Preencha seu nome e o título."); (!gn ? $("gn") : $("gt")).focus(); return; }
        var gd = $("gd").value.trim(), gc = $("gc").value, gpr = $("gpr").value, gds = $("gdesc").value.trim(), gim = pend.slice();
        await act(async function () {
            var infoExtra = [gp, gd].filter(Boolean).join(", ");
            var t = { id: uuid(), num: 0, title: gt, desc: gds, userId: null, cat: gc, prio: gpr, status: "Aberto", tech: "", start: Date.now(), end: null, created: Date.now(), updated: Date.now(), sNome: gn, sPc: gp, sDep: gd, notes: [], _q: [], _new: true };
            var n = log(t, "Chamado aberto por " + gn + (infoExtra ? " (" + infoExtra + ")" : "") + ".");
            if (gim.length) { n.files = gim; n.imgs = gim; }
            await persist(t);
            S.tickets.unshift(t); pend = []; sent = t.num;
        });
        return;
    }
    if (a === "savet") {
        var ti = $("ft").value.trim(); if (!ti) { $("ft").focus(); return; }
        var userId = $("fu").value, desc = $("fd").value.trim(), cat = $("fc").value, prio = $("fp").value, start = fromLv($("fs").value), imgs = pend.slice();
        await act(async function () {
            var t = { id: uuid(), num: 0, title: ti, desc: desc, userId: userId, cat: cat, prio: prio, status: "Aberto", tech: "", start: start, end: null, created: Date.now(), updated: Date.now(), notes: [], _q: [], _new: true };
            var us = user(userId) || {};
            var n = log(t, "Chamado aberto por " + us.nome + " (" + us.pc + ").");
            if (imgs.length) { n.files = imgs; n.imgs = imgs; }
            await persist(t);
            S.tickets.unshift(t); pend = []; form = null;
        });
        return;
    }
    if (a === "note") {
        var tx = $("nt").value.trim(), au = $("na").value.trim();
        if (!tx || !au) { (tx ? $("na") : $("nt")).focus(); return; }
        var imgs2 = pend.slice(), t3 = tk(sel);
        await act(async function () {
            S.author = au; try { localStorage.setItem("chamados_autor", au); } catch (e) { }
            var n = log(t3, tx, au);
            if (imgs2.length) { n.files = imgs2; n.imgs = imgs2; }
            pend = []; await persist(t3);
        }, true);
        return;
    }
    if (a === "saveu") {
        var nm = $("un").value.trim(), pc = $("up").value.trim();
        if (!nm || !pc) { (pc ? $("un") : $("up")).focus(); setWarn("Preencha 'Nome do computador' e 'Quem usa'."); return; }
        var rawSenha = $("us").value;
        var d = {
            nome: nm,
            pc: pc,
            login: $("ul").value.trim(),
            senha: rawSenha,
            mem: $("um").value.trim(),
            cpu: $("uc").value.trim(),
            dep: $("ud").value.trim(),
            remoto: $("ur").value.trim()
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
                print_caminho: printCaminho
            }).select("ordem_cadastro, senha_id").single());

            d.ordem = savedRow && savedRow.ordem_cadastro != null
                ? Number(savedRow.ordem_cadastro)
                : (editing ? editing.ordem : (S.users.reduce(function (m, item) { return Math.max(m, item.ordem || 0); }, 0) + 1));

            var sid = savedRow && savedRow.senha_id ? savedRow.senha_id : (editing ? editing.senha_id : null);
            if (rawSenha) {
                var rpcSid = chk(await sb.rpc("salvar_senha_maquina", { p_id: id, p_senha: rawSenha }));
                if (typeof rpcSid === "string" && rpcSid) sid = rpcSid;
            }
            d.senha_id = sid || null;
            d.hasVault = !!d.senha_id;
            d.senha = rawSenha || (editing ? editing.senha : "");
            d.printCaminho = printCaminho || "";
            d.printUrl = printUrl;
            if (editing) Object.assign(editing, d);
            else {
                var nextIdx = S.users.reduce(function (m, item) { return Math.max(m, item._idx || 0); }, -1) + 1;
                S.users.push(Object.assign({ id: id, _idx: nextIdx, ordem: d.ordem }, d));
            }
            uPrintData = "";
            form = null;
        }, true);
        return;
    }
    if (a === "delu") {
        if (role !== "admin") { setWarn("Apenas administradores podem excluir usuários."); return; }
        if (form && form.del === v) {
            await act(async function () {
                chk(await sb.from("usuarios").delete().eq("id", v));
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
    else if (a === "tab") { view = v; sel = null; form = null; rowLimit = 10; }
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
            if (k === "status" && CL.indexOf(val) < 0 && t.end) { t.end = null; log(t, "Chamado reaberto: hora de término removida."); }
            var lbl = { status: "Status", prio: "Prioridade", cat: "Categoria" }[k];
            log(t, lbl + " alterado de “" + oldVal + "” para “" + val + "”.");
            await persist(t);
        }, true);
    }
    else if (el.dataset.a === "link") {
        var tl = tk(sel), mu = user(el.value); if (!tl || !mu) return;
        await act(async function () { log(tl, "Vinculado à máquina cadastrada: " + mu.nome + " (" + mu.pc + ")."); tl.userId = mu.id; await persist(tl); }, true);
    }
    else if (el.id === "fi") { Array.prototype.forEach.call(el.files, addImg); el.value = ""; }
    else if (el.id === "ufi") { if (el.files && el.files[0]) handleUserPrintFile(el.files[0]); el.value = ""; }
    else if (el.id === "st" || el.id === "en") { await timeChange(el); }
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
function boot() { booted = true; var m = sess && sess.user && sess.user.user_metadata; if (!S.author && m && m.nome) S.author = m.nome; act(reload); }
sb.auth.onAuthStateChange(function (ev, s) {
    if (ev === "PASSWORD_RECOVERY") {
        sess = s;
        recoveryMode = true;
        render();
        return;
    }
    if (ev === "SIGNED_OUT") {
        sess = null; booted = false; loaded = false; recoveryMode = false;
        S.users = []; S.tickets = []; S.emails = []; sel = null; form = null; uPrintData = ""; setWarn(""); render();
    }
    else if (ev === "SIGNED_IN" && s && !booted && !recoveryMode) { sess = s; setTimeout(boot, 0); }
    else if (s) { sess = s; }
});
sb.auth.getSession().then(function (r) {
    sess = r.data && r.data.session;
    if (sess && !booted) boot(); else render();
});
render();
