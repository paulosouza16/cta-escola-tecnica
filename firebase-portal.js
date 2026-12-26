/**
 * ============================================================================
 * PORTAL AUTENTICADO — FIREBASE AUTH, FIRESTORE, STORAGE E COMUNICADOS DIÁRIOS
 * CTA Escola Técnica (Unidade Bangu · Plano Spark)
 * ============================================================================
 * - Área do Aluno (secretaria.html):
 *     * Login com e-mail e senha (Firebase Auth) — sem expor CPF/e-mail no navegador
 *     * Cadastro com verificação de e-mail, WhatsApp, CPF único (cpfs_cadastrados/{sha256})
 *     * Senha mínima de 8 caracteres + botão mostrar/ocultar + "Esqueci minha senha"
 *     * Mensagem de erro genérica + limite de tentativas
 *     * Requerimentos + upload real de anexos no Firebase Storage (/requerimentos/{uid}/{protocolo}/...)
 *     * Consulta restrita exclusivamente aos próprios protocolos e anexos do aluno autenticado
 *     * Mural de Comunicados Diários (Newsletter) com opção de ativar/desativar recebimento
 * - Área da Coordenação (painel-secretaria.html):
 *     * Login único por funcionário (Firebase Auth + equipe_secretaria/{uid}.ativo == true)
 *     * Sem cadastro aberto, sem usuário/senha hardcoded
 *     * Recuperação de senha + limite de tentativas + saída automática após 15 min de inatividade
 *     * Nenhum dado, anexo ou exportação (CSV/JSON) carrega sem autenticação validada
 *     * Preserva e exibe registros históricos (incluindo unidade anterior)
 *     * Publicação/exclusão de Comunicados Diários e exportação de inscritos na Newsletter
 */
document.addEventListener("DOMContentLoaded", () => {
  const secConfig = window.CTA_SECRETARIA_CONFIG || {};
  const fbConfig = secConfig.firebaseClientConfig || null;

  // =========================================================================
  // 1. BOTÕES MOSTRAR / OCULTAR SENHA (global nas páginas de login)
  // =========================================================================
  document.querySelectorAll("[data-toggle-password]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetId = btn.getAttribute("data-toggle-password");
      const input = targetId ? document.getElementById(targetId) : null;
      if (!input) return;
      const isHidden = input.type === "password";
      input.type = isHidden ? "text" : "password";
      btn.textContent = isHidden ? "Ocultar" : "Mostrar";
      btn.setAttribute("aria-pressed", String(isHidden));
      btn.setAttribute("aria-label", isHidden ? "Ocultar senha" : "Mostrar senha");
    });
  });

  const isAlunoPage = Boolean(document.getElementById("portal-aluno-wrap"));
  const isStaffPage = Boolean(document.getElementById("painel-login-form") && document.getElementById("painel-dashboard"));
  if (!isAlunoPage && !isStaffPage) return;

  // =========================================================================
  // 2. INICIALIZAÇÃO DO FIREBASE SDK
  // =========================================================================
  if (typeof window.firebase === "undefined" || !fbConfig || !fbConfig.apiKey || !fbConfig.projectId) {
    const fallbackAlert =
      document.getElementById("aluno-login-alert") || document.getElementById("painel-login-alert");
    if (fallbackAlert) {
      fallbackAlert.textContent =
        "Serviço de autenticação indisponível no momento. Recarregue a página ou tente novamente mais tarde.";
      fallbackAlert.classList.remove("icon-hidden");
    }
    return;
  }

  if (!window.firebase.apps.length) {
    window.firebase.initializeApp(fbConfig);
  }
  const auth = window.firebase.auth();
  auth.languageCode = "pt-BR";
  const db = window.firebase.firestore();
  const storage = window.firebase.storage ? window.firebase.storage() : null;

  // =========================================================================
  // 3. UTILITÁRIOS DE SEGURANÇA, VALIDAÇÃO E FORMATAÇÃO
  // =========================================================================
  const MAX_LOGIN_ATTEMPTS = 5;
  const LOGIN_LOCK_MS = 5 * 60 * 1000; // 5 minutos
  const STAFF_INACTIVITY_MS = 15 * 60 * 1000; // 15 minutos
  const MAX_FILE_BYTES = (secConfig.upload && secConfig.upload.limiteTamanhoBytes) || 5 * 1024 * 1024;
  const ALLOWED_MIMES = ["application/pdf", "image/jpeg", "image/png"];
  const ALLOWED_EXTS = [".pdf", ".jpg", ".jpeg", ".png"];
  const ALLOWED_COURSES = ["Eletrotécnica", "Enfermagem", "Informática"];

  function onlyDigits(raw) {
    return String(raw || "").replace(/\D/g, "");
  }

  function maskCPFValue(raw) {
    const d = onlyDigits(raw).slice(0, 11);
    if (d.length > 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
    if (d.length > 6) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
    if (d.length > 3) return `${d.slice(0, 3)}.${d.slice(3)}`;
    return d;
  }

  function maskCPFDisplay(raw) {
    const d = onlyDigits(raw);
    if (d.length !== 11) return "***.***.***-**";
    return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  }

  function maskPhoneValue(raw) {
    const d = onlyDigits(raw).slice(0, 11);
    if (d.length > 10) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7, 11)}`;
    if (d.length > 6) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6, 10)}`;
    if (d.length > 2) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length > 0) return `(${d}`;
    return "";
  }

  function validateCPFDigits(raw) {
    const cpf = onlyDigits(raw);
    if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
    let sum = 0;
    for (let i = 0; i < 9; i++) sum += parseInt(cpf.charAt(i), 10) * (10 - i);
    let rev = 11 - (sum % 11);
    if (rev === 10 || rev === 11) rev = 0;
    if (rev !== parseInt(cpf.charAt(9), 10)) return false;
    sum = 0;
    for (let i = 0; i < 10; i++) sum += parseInt(cpf.charAt(i), 10) * (11 - i);
    rev = 11 - (sum % 11);
    if (rev === 10 || rev === 11) rev = 0;
    return rev === parseInt(cpf.charAt(10), 10);
  }

  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
  }

  async function sha256Hex(raw) {
    const data = new TextEncoder().encode(String(raw || ""));
    const hashBuffer = await window.crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  function formatFileSize(bytes) {
    if (!bytes || bytes < 1024) return `${bytes || 0} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function formatDateBR(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString("pt-BR");
  }

  function formatShortDateBR(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
  }

  function getStatusBadgeClass(status) {
    if (status === "Em análise") return "secretaria-status-badge--analise";
    if (status === "Pendente de documentos") return "secretaria-status-badge--pendente";
    if (status === "Concluído") return "secretaria-status-badge--concluido";
    return "secretaria-status-badge--recebido";
  }

  function generateProtocolCode() {
    const year = new Date().getFullYear();
    const randomPart = Math.floor(100000 + Math.random() * 900000);
    return `CTA-${year}-${randomPart}`;
  }

  function getLoginThrottleState(scopeKey) {
    try {
      const raw = window.sessionStorage.getItem(`cta_login_throttle_${scopeKey}`);
      return raw ? JSON.parse(raw) : { attempts: 0, lockedUntil: 0 };
    } catch (_e) {
      return { attempts: 0, lockedUntil: 0 };
    }
  }

  function checkLoginLock(scopeKey) {
    const state = getLoginThrottleState(scopeKey);
    const now = Date.now();
    if (state.lockedUntil && state.lockedUntil > now) {
      const remainingSec = Math.ceil((state.lockedUntil - now) / 1000);
      const mins = Math.ceil(remainingSec / 60);
      return {
        locked: true,
        message: `Muitas tentativas incorretas. Aguarde aproximadamente ${mins} minuto(s) antes de tentar novamente.`
      };
    }
    return { locked: false, message: "" };
  }

  function recordFailedLogin(scopeKey) {
    const state = getLoginThrottleState(scopeKey);
    const nextAttempts = (state.attempts || 0) + 1;
    const lockedUntil = nextAttempts >= MAX_LOGIN_ATTEMPTS ? Date.now() + LOGIN_LOCK_MS : 0;
    try {
      window.sessionStorage.setItem(
        `cta_login_throttle_${scopeKey}`,
        JSON.stringify({ attempts: nextAttempts, lockedUntil })
      );
    } catch (_e) {
      // ignore
    }
    return { attempts: nextAttempts, lockedUntil };
  }

  function clearFailedLogins(scopeKey) {
    try {
      window.sessionStorage.removeItem(`cta_login_throttle_${scopeKey}`);
    } catch (_e) {
      // ignore
    }
  }

  function showAlert(el, message, variant = "error") {
    if (!el) return;
    el.className = `bolsao-alert ${variant === "success" ? "bolsao-alert--success" : variant === "warning" ? "bolsao-alert--warning" : "bolsao-alert--error"}`;
    el.textContent = message;
    el.classList.remove("icon-hidden");
  }

  function hideAlert(el) {
    if (!el) return;
    el.textContent = "";
    el.classList.add("icon-hidden");
  }

  function setFieldError(inputEl, errorId, msg) {
    const sp = document.getElementById(errorId);
    if (sp) sp.textContent = msg || "";
    if (inputEl) {
      if (msg) inputEl.setAttribute("aria-invalid", "true");
      else inputEl.removeAttribute("aria-invalid");
    }
  }

  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  // =========================================================================
  // 4. ÁREA DO ALUNO (secretaria.html)
  // =========================================================================
  if (isAlunoPage) {
    const authGate = document.getElementById("aluno-auth-gate");
    const verifyGate = document.getElementById("aluno-verify-gate");
    const verifyEmailEl = document.getElementById("aluno-verify-email");
    const verifyFeedback = document.getElementById("aluno-verify-feedback");
    const verifyRefreshBtn = document.getElementById("aluno-verify-refresh-btn");
    const verifyResendBtn = document.getElementById("aluno-verify-resend-btn");
    const verifyLogoutBtn = document.getElementById("aluno-verify-logout-btn");
    const privateArea = document.getElementById("aluno-private-area");

    const tabAlunoLogin = document.getElementById("tab-aluno-login");
    const tabAlunoCad = document.getElementById("tab-aluno-cadastro");
    const painelAlunoLogin = document.getElementById("painel-aluno-login");
    const painelAlunoCad = document.getElementById("painel-aluno-cadastro");

    const alunoLogadoNome = document.getElementById("aluno-logado-nome");
    const alunoLogadoResumo = document.getElementById("aluno-logado-resumo");
    const alunoLogoutBtn = document.getElementById("aluno-logout-btn");

    // Login + Esqueci minha senha
    const loginForm = document.getElementById("aluno-login-form");
    const loginEmail = document.getElementById("aluno-login-identificador");
    const loginSenha = document.getElementById("aluno-login-senha");
    const loginHp = document.getElementById("aluno-login-hp");
    const loginAlert = document.getElementById("aluno-login-alert");
    const loginSubmitBtn = document.getElementById("aluno-login-submit");

    const forgotToggleBtn = document.getElementById("aluno-forgot-toggle-btn");
    const resetBox = document.getElementById("aluno-reset-box");
    const resetForm = document.getElementById("aluno-reset-form");
    const resetEmailInput = document.getElementById("aluno-reset-email");
    const resetFeedback = document.getElementById("aluno-reset-feedback");
    const resetCancelBtn = document.getElementById("aluno-reset-cancel-btn");
    const resetSubmitBtn = document.getElementById("aluno-reset-submit-btn");

    // Cadastro
    const cadForm = document.getElementById("aluno-cadastro-form");
    const cadNome = document.getElementById("aluno-cad-nome");
    const cadCpf = document.getElementById("aluno-cad-cpf");
    const cadWhatsapp = document.getElementById("aluno-cad-whatsapp");
    const cadEmail = document.getElementById("aluno-cad-email");
    const cadUnidade = document.getElementById("aluno-cad-unidade");
    const cadCurso = document.getElementById("aluno-cad-curso");
    const cadSenha = document.getElementById("aluno-cad-senha");
    const cadConfSenha = document.getElementById("aluno-cad-confirmar-senha");
    const cadNewsletter = document.getElementById("aluno-cad-newsletter");
    const cadLgpd = document.getElementById("aluno-cad-lgpd");
    const cadHp = document.getElementById("aluno-cad-hp");
    const cadAlert = document.getElementById("aluno-cad-alert");
    const cadSubmitBtn = document.getElementById("aluno-cad-submit");

    // Abas da Área Privada do Aluno
    const tabBtnCom = document.getElementById("tab-btn-comunicados");
    const tabBtnReq = document.getElementById("tab-btn-requerimento");
    const tabBtnConsulta = document.getElementById("tab-btn-consulta");
    const painelCom = document.getElementById("painel-comunicados");
    const painelReq = document.getElementById("painel-novo-requerimento");
    const painelConsulta = document.getElementById("painel-consultar-protocolo");
    const comBadge = document.getElementById("aluno-comunicados-badge");

    // Comunicados / Newsletter
    const newsletterStatusTitle = document.getElementById("aluno-newsletter-status-title");
    const newsletterStatusDesc = document.getElementById("aluno-newsletter-status-desc");
    const newsletterToggleBtn = document.getElementById("aluno-newsletter-toggle");
    const newsletterFeedback = document.getElementById("aluno-newsletter-feedback");
    const comFiltro = document.getElementById("aluno-comunicados-filtro");
    const comRefreshBtn = document.getElementById("aluno-comunicados-refresh");
    const comListEl = document.getElementById("aluno-comunicados-list");

    // Novo Requerimento
    const secretariaForm = document.getElementById("secretaria-form");
    const secNome = document.getElementById("sec-nome");
    const secCpf = document.getElementById("sec-cpf");
    const secRg = document.getElementById("sec-rg");
    const secEmail = document.getElementById("sec-email");
    const secSexo = document.getElementById("sec-sexo");
    const secUnidade = document.getElementById("sec-unidade");
    const secCurso = document.getElementById("sec-curso");
    const secAnoConclusao = document.getElementById("sec-ano-conclusao");
    const secTipoReq = document.getElementById("sec-tipo-requerimento");
    const secOutrosWrap = document.getElementById("sec-outros-wrap");
    const secOutrosDesc = document.getElementById("sec-outros-descricao");
    const secLgpd = document.getElementById("sec-lgpd");
    const secHp = document.getElementById("sec-website-hp");
    const secFormAlert = document.getElementById("sec-form-alert");
    const secSuccess = document.getElementById("sec-success");
    const secProtocolNumber = document.getElementById("sec-protocol-number");
    const secSummary = document.getElementById("sec-summary");
    const secSubmitBtn = document.getElementById("sec-submit-btn");
    const secGoToConsultaBtn = document.getElementById("sec-go-to-consulta-btn");
    const secPrintBtn = document.getElementById("sec-print-btn");
    const secResetBtn = document.getElementById("sec-reset-btn");
    const secSlotReservista = document.getElementById("sec-slot-certificado_reservista");
    const secFileReservista = document.getElementById("sec-file-certificado_reservista");
    const secAnexosCountTitle = document.getElementById("sec-anexos-count-title");

    // Meus Protocolos / Consulta
    const meusProtocolosBox = document.getElementById("aluno-meus-protocolos-box");
    const meusProtocolosList = document.getElementById("aluno-meus-protocolos-list");
    const consultaForm = document.getElementById("sec-consulta-form");
    const consultaProtocolo = document.getElementById("consulta-protocolo");
    const consultaCpf = document.getElementById("consulta-cpf");
    const consultaHp = document.getElementById("consulta-hp");
    const consultaAlert = document.getElementById("consulta-alert");
    const consultaResultado = document.getElementById("consulta-resultado");
    const consultaResProtocolo = document.getElementById("consulta-res-protocolo");
    const consultaResBadge = document.getElementById("consulta-res-badge");
    const consultaResTimeline = document.getElementById("consulta-res-timeline");
    const consultaResDetails = document.getElementById("consulta-res-details");
    const consultaResAnexosWrap = document.getElementById("consulta-res-anexos-wrap");
    const consultaResAnexosList = document.getElementById("consulta-res-anexos-list");
    const consultaResObs = document.getElementById("consulta-res-obs");

    const anexoIds = [
      "certidao_nascimento",
      "rg_cpf",
      "comprovante_residencia",
      "historico_escolar_anterior",
      "certificado_reservista"
    ];

    let currentAuthUser = null;
    let currentStudentProfile = null;
    let myProtocolsCache = [];
    let comunicadosCache = [];
    let isRegisteringStudent = false;
    let lastVerifyResendAt = 0;

    function switchAuthTab(mode) {
      const isCad = mode === "cadastro";
      if (tabAlunoLogin) {
        tabAlunoLogin.classList.toggle("secretaria-auth-tab--active", !isCad);
        tabAlunoLogin.setAttribute("aria-pressed", String(!isCad));
      }
      if (tabAlunoCad) {
        tabAlunoCad.classList.toggle("secretaria-auth-tab--active", isCad);
        tabAlunoCad.setAttribute("aria-pressed", String(isCad));
      }
      if (painelAlunoLogin) painelAlunoLogin.classList.toggle("icon-hidden", isCad);
      if (painelAlunoCad) painelAlunoCad.classList.toggle("icon-hidden", !isCad);
    }

    if (tabAlunoLogin && tabAlunoCad) {
      tabAlunoLogin.addEventListener("click", () => switchAuthTab("login"));
      tabAlunoCad.addEventListener("click", () => switchAuthTab("cadastro"));
    }

    function switchStudentAreaTab(mode) {
      const map = [
        { key: "comunicados", btn: tabBtnCom, panel: painelCom },
        { key: "requerimento", btn: tabBtnReq, panel: painelReq },
        { key: "consulta", btn: tabBtnConsulta, panel: painelConsulta }
      ];
      map.forEach((item) => {
        const active = item.key === mode;
        if (item.btn) {
          item.btn.classList.toggle("secretaria-mode-btn--active", active);
          item.btn.setAttribute("aria-pressed", String(active));
        }
        if (item.panel) {
          item.panel.classList.toggle("icon-hidden", !active);
        }
      });
      if (mode === "consulta") loadAndRenderMyProtocols();
      if (mode === "comunicados") loadAndRenderComunicados();
    }

    if (tabBtnCom) tabBtnCom.addEventListener("click", () => switchStudentAreaTab("comunicados"));
    if (tabBtnReq) tabBtnReq.addEventListener("click", () => switchStudentAreaTab("requerimento"));
    if (tabBtnConsulta) tabBtnConsulta.addEventListener("click", () => switchStudentAreaTab("consulta"));

    // Máscaras de CPF e WhatsApp
    [cadCpf, secCpf, consultaCpf].forEach((el) => {
      if (!el) return;
      el.addEventListener("input", (e) => {
        e.target.value = maskCPFValue(e.target.value);
      });
    });

    if (cadWhatsapp) {
      cadWhatsapp.addEventListener("input", (e) => {
        e.target.value = maskPhoneValue(e.target.value);
        setFieldError(cadWhatsapp, "aluno-cad-whatsapp-error", "");
      });
    }

    // Esqueci minha senha (Aluno)
    if (forgotToggleBtn && resetBox) {
      forgotToggleBtn.addEventListener("click", () => {
        resetBox.classList.toggle("icon-hidden");
        hideAlert(resetFeedback);
        if (!resetBox.classList.contains("icon-hidden") && resetEmailInput && loginEmail) {
          if (loginEmail.value.trim()) resetEmailInput.value = loginEmail.value.trim();
          resetEmailInput.focus();
        }
      });
    }

    if (resetCancelBtn && resetBox) {
      resetCancelBtn.addEventListener("click", () => {
        resetBox.classList.add("icon-hidden");
        hideAlert(resetFeedback);
      });
    }

    if (resetForm) {
      resetForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        hideAlert(resetFeedback);
        const em = resetEmailInput ? resetEmailInput.value.trim() : "";
        if (!isValidEmail(em)) {
          showAlert(resetFeedback, "Informe um endereço de e-mail válido.", "error");
          return;
        }
        if (resetSubmitBtn) resetSubmitBtn.disabled = true;
        try {
          await auth.sendPasswordResetEmail(em);
        } catch (_err) {
          // Mensagem neutra intencional para não expor se o e-mail está cadastrado
        } finally {
          if (resetSubmitBtn) resetSubmitBtn.disabled = false;
        }
        showAlert(
          resetFeedback,
          "Se houver um cadastro vinculado a este e-mail, enviamos um link para redefinir sua senha. Verifique sua caixa de entrada e spam.",
          "success"
        );
      });
    }

    // Cadastro de Novo Aluno (Firebase Auth + CPF único no Firestore + Verificação de E-mail)
    if (cadForm) {
      cadForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (cadHp && cadHp.value.trim() !== "") return;
        hideAlert(cadAlert);

        let firstBad = null;
        function markCad(el, errId, msg) {
          setFieldError(el, errId, msg);
          if (msg && !firstBad && el) firstBad = el;
        }

        const nomeVal = cadNome ? cadNome.value.trim() : "";
        markCad(
          cadNome,
          "aluno-cad-nome-error",
          nomeVal.length < 5 || !nomeVal.includes(" ") ? "Informe seu nome completo (nome e sobrenome)." : ""
        );

        const cpfVal = cadCpf ? cadCpf.value.trim() : "";
        const cpfDigits = onlyDigits(cpfVal);
        markCad(
          cadCpf,
          "aluno-cad-cpf-error",
          !validateCPFDigits(cpfVal) ? "Informe um CPF válido (11 dígitos)." : ""
        );

        const whatsVal = cadWhatsapp ? cadWhatsapp.value.trim() : "";
        const whatsDigits = onlyDigits(whatsVal);
        markCad(
          cadWhatsapp,
          "aluno-cad-whatsapp-error",
          whatsDigits.length < 10 || whatsDigits.length > 11
            ? "Informe um WhatsApp válido com DDD (10 ou 11 dígitos)."
            : ""
        );

        const emailVal = cadEmail ? cadEmail.value.trim().toLowerCase() : "";
        markCad(cadEmail, "aluno-cad-email-error", !isValidEmail(emailVal) ? "Informe um e-mail válido." : "");

        const cursoVal = cadCurso ? cadCurso.value : "";
        markCad(
          cadCurso,
          "aluno-cad-curso-error",
          !ALLOWED_COURSES.includes(cursoVal) ? "Selecione seu curso técnico na Unidade Bangu." : ""
        );

        const senhaVal = cadSenha ? cadSenha.value : "";
        markCad(
          cadSenha,
          "aluno-cad-senha-error",
          senhaVal.length < 8 ? "A senha deve ter no mínimo 8 caracteres." : ""
        );

        const confVal = cadConfSenha ? cadConfSenha.value : "";
        markCad(
          cadConfSenha,
          "aluno-cad-confirmar-senha-error",
          !confVal || confVal !== senhaVal ? "A confirmação de senha não confere." : ""
        );

        markCad(
          cadLgpd,
          "aluno-cad-lgpd-error",
          !cadLgpd || !cadLgpd.checked ? "Confirme a autorização LGPD para criar seu cadastro." : ""
        );

        if (firstBad) {
          firstBad.focus();
          return;
        }

        if (cadSubmitBtn) {
          cadSubmitBtn.disabled = true;
          cadSubmitBtn.setAttribute("aria-busy", "true");
        }

        isRegisteringStudent = true;
        let createdUser = null;
        try {
          const cpfHash = await sha256Hex(cpfDigits);
          const cred = await auth.createUserWithEmailAndPassword(emailVal, senhaVal);
          createdUser = cred.user;
          const nowIso = new Date().toISOString();

          // 1. Garante CPF único no servidor (se já existir, as regras negam e revertemos a conta)
          try {
            await db.collection("cpfs_cadastrados").doc(cpfHash).set({
              uid: createdUser.uid,
              criadoEm: nowIso
            });
          } catch (cpfErr) {
            try {
              await createdUser.delete();
            } catch (_delErr) {
              await auth.signOut();
            }
            createdUser = null;
            if (cpfErr && cpfErr.code === "permission-denied") {
              showAlert(
                cadAlert,
                "Já existe um cadastro vinculado a este CPF. Caso já tenha conta, faça login ou use 'Esqueci minha senha'.",
                "error"
              );
            } else {
              showAlert(
                cadAlert,
                "Não foi possível concluir seu cadastro agora. Tente novamente em instantes.",
                "error"
              );
            }
            return;
          }

          // 2. Salva perfil do aluno no Firestore
          const profileData = {
            uid: createdUser.uid,
            nome: nomeVal,
            email: emailVal,
            whatsapp: whatsVal,
            cpfHash,
            cpfMasked: maskCPFDisplay(cpfDigits),
            unidade: "Bangu",
            curso: cursoVal,
            newsletterOptIn: Boolean(cadNewsletter && cadNewsletter.checked),
            consentimentoLgpd: true,
            cadastradoEm: nowIso,
            atualizadoEm: nowIso
          };

          await db.collection("usuarios_alunos").doc(createdUser.uid).set(profileData);
          currentStudentProfile = profileData;

          // 3. Envia e-mail de verificação obrigatório
          await createdUser.sendEmailVerification();
          cadForm.reset();
          if (cadUnidade) cadUnidade.value = "Bangu";
          if (cadNewsletter) cadNewsletter.checked = true;

          renderVerifyGate(createdUser);
        } catch (err) {
          if (createdUser) {
            try {
              await createdUser.delete();
            } catch (_e) {
              // ignore
            }
          }
          const code = err && err.code ? err.code : "";
          if (code === "auth/email-already-in-use") {
            showAlert(
              cadAlert,
              "Não foi possível concluir o cadastro com os dados informados. Se você já possui conta, acesse pela aba de login ou recupere sua senha.",
              "error"
            );
          } else if (code === "auth/weak-password") {
            showAlert(cadAlert, "Escolha uma senha mais forte com pelo menos 8 caracteres.", "error");
          } else {
            showAlert(
              cadAlert,
              "Não foi possível concluir seu cadastro no momento. Verifique sua conexão e tente novamente.",
              "error"
            );
          }
        } finally {
          isRegisteringStudent = false;
          if (cadSubmitBtn) {
            cadSubmitBtn.disabled = false;
            cadSubmitBtn.removeAttribute("aria-busy");
          }
        }
      });
    }

    // Login do Aluno (Firebase Auth + erro genérico + limite de tentativas)
    if (loginForm) {
      loginForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (loginHp && loginHp.value.trim() !== "") return;
        hideAlert(loginAlert);

        const lock = checkLoginLock("aluno");
        if (lock.locked) {
          showAlert(loginAlert, lock.message, "error");
          return;
        }

        const emVal = loginEmail ? loginEmail.value.trim().toLowerCase() : "";
        const pwVal = loginSenha ? loginSenha.value : "";

        let hasErr = false;
        if (!isValidEmail(emVal)) {
          setFieldError(loginEmail, "aluno-login-identificador-error", "Informe um e-mail válido.");
          hasErr = true;
        } else {
          setFieldError(loginEmail, "aluno-login-identificador-error", "");
        }

        if (!pwVal || pwVal.length < 8) {
          setFieldError(loginSenha, "aluno-login-senha-error", "Informe sua senha (mínimo 8 caracteres).");
          hasErr = true;
        } else {
          setFieldError(loginSenha, "aluno-login-senha-error", "");
        }

        if (hasErr) return;

        if (loginSubmitBtn) {
          loginSubmitBtn.disabled = true;
          loginSubmitBtn.setAttribute("aria-busy", "true");
        }

        try {
          await auth.signInWithEmailAndPassword(emVal, pwVal);
          clearFailedLogins("aluno");
          loginForm.reset();
        } catch (err) {
          const code = err && err.code ? err.code : "";
          if (code === "auth/too-many-requests") {
            showAlert(
              loginAlert,
              "Muitas tentativas de acesso em sequência. Aguarde alguns minutos ou use 'Esqueci minha senha'.",
              "error"
            );
          } else {
            const res = recordFailedLogin("aluno");
            if (res.lockedUntil) {
              showAlert(
                loginAlert,
                "Muitas tentativas incorretas. Aguarde 5 minutos antes de tentar novamente.",
                "error"
              );
            } else {
              showAlert(loginAlert, "Dados incorretos. Verifique seu e-mail e senha e tente novamente.", "error");
            }
          }
        } finally {
          if (loginSubmitBtn) {
            loginSubmitBtn.disabled = false;
            loginSubmitBtn.removeAttribute("aria-busy");
          }
        }
      });
    }

    // Tela de Verificação de E-mail Pendente
    function renderVerifyGate(user) {
      if (authGate) authGate.classList.add("icon-hidden");
      if (privateArea) privateArea.classList.add("icon-hidden");
      if (verifyGate) verifyGate.classList.remove("icon-hidden");
      if (verifyEmailEl) verifyEmailEl.textContent = user && user.email ? user.email : "seu e-mail";
    }

    if (verifyRefreshBtn) {
      verifyRefreshBtn.addEventListener("click", async () => {
        hideAlert(verifyFeedback);
        const user = auth.currentUser;
        if (!user) return;
        verifyRefreshBtn.disabled = true;
        try {
          await user.reload();
          await user.getIdToken(true);
          if (user.emailVerified) {
            await openStudentPrivateArea(user);
          } else {
            showAlert(
              verifyFeedback,
              "Seu e-mail ainda não consta como verificado. Clique no link enviado à sua caixa de entrada e tente novamente.",
              "warning"
            );
          }
        } catch (_err) {
          showAlert(verifyFeedback, "Não foi possível atualizar o status agora. Tente novamente.", "error");
        } finally {
          verifyRefreshBtn.disabled = false;
        }
      });
    }

    if (verifyResendBtn) {
      verifyResendBtn.addEventListener("click", async () => {
        hideAlert(verifyFeedback);
        const user = auth.currentUser;
        if (!user) return;
        const now = Date.now();
        if (now - lastVerifyResendAt < 60000) {
          showAlert(verifyFeedback, "Aguarde 1 minuto antes de solicitar outro e-mail de verificação.", "warning");
          return;
        }
        verifyResendBtn.disabled = true;
        try {
          await user.sendEmailVerification();
          lastVerifyResendAt = Date.now();
          showAlert(verifyFeedback, "Novo link de verificação enviado! Verifique sua caixa de entrada e spam.", "success");
        } catch (_err) {
          showAlert(verifyFeedback, "Não foi possível reenviar agora. Tente novamente em alguns minutos.", "error");
        } finally {
          verifyResendBtn.disabled = false;
        }
      });
    }

    [verifyLogoutBtn, alunoLogoutBtn].forEach((btn) => {
      if (!btn) return;
      btn.addEventListener("click", async () => {
        myProtocolsCache = [];
        comunicadosCache = [];
        currentStudentProfile = null;
        await auth.signOut();
      });
    });

    // Preferência da Newsletter de Comunicados Diários
    function updateNewsletterUI() {
      const optIn = currentStudentProfile ? currentStudentProfile.newsletterOptIn !== false : true;
      if (newsletterStatusTitle) {
        newsletterStatusTitle.textContent = optIn
          ? "Atualizações diárias ativadas"
          : "Atualizações diárias desativadas";
      }
      if (newsletterStatusDesc) {
        newsletterStatusDesc.textContent = optIn
          ? `O e-mail ${currentStudentProfile?.email || ""} está inscrito para receber os comunicados e informativos da escola.`
          : "Você ainda pode ler todos os avisos no mural abaixo, mas seu e-mail não receberá os envios da newsletter.";
      }
      if (newsletterToggleBtn) {
        newsletterToggleBtn.textContent = optIn ? "Desativar recebimento" : "Ativar atualizações diárias";
      }
    }

    if (newsletterToggleBtn) {
      newsletterToggleBtn.addEventListener("click", async () => {
        if (!currentAuthUser || !currentStudentProfile) return;
        hideAlert(newsletterFeedback);
        const nextOptIn = !(currentStudentProfile.newsletterOptIn !== false);
        newsletterToggleBtn.disabled = true;
        try {
          const nowIso = new Date().toISOString();
          await db.collection("usuarios_alunos").doc(currentAuthUser.uid).update({
            newsletterOptIn: nextOptIn,
            atualizadoEm: nowIso
          });
          currentStudentProfile.newsletterOptIn = nextOptIn;
          updateNewsletterUI();
          showAlert(
            newsletterFeedback,
            nextOptIn
              ? "Preferência salva: você está inscrito para receber atualizações diárias de comunicados."
              : "Preferência salva: recebimento da newsletter desativado.",
            "success"
          );
        } catch (_err) {
          showAlert(newsletterFeedback, "Não foi possível salvar sua preferência agora. Tente novamente.", "error");
        } finally {
          newsletterToggleBtn.disabled = false;
        }
      });
    }

    // Mural de Comunicados Diários
    function getReadComunicadosSet() {
      if (!currentAuthUser) return new Set();
      try {
        const raw = window.localStorage.getItem(`cta_comunicados_lidos_${currentAuthUser.uid}`);
        return new Set(raw ? JSON.parse(raw) : []);
      } catch (_e) {
        return new Set();
      }
    }

    function markComunicadoAsRead(id) {
      if (!currentAuthUser || !id) return;
      const set = getReadComunicadosSet();
      set.add(id);
      try {
        window.localStorage.setItem(`cta_comunicados_lidos_${currentAuthUser.uid}`, JSON.stringify(Array.from(set)));
      } catch (_e) {
        // ignore
      }
      renderComunicadosFeed();
    }

    function renderComunicadosFeed() {
      if (!comListEl) return;
      const studentCourse = currentStudentProfile?.curso || "";
      const filterVal = comFiltro ? comFiltro.value : "relevantes";
      const readSet = getReadComunicadosSet();

      const relevantAll = comunicadosCache.filter(
        (c) => c.publico === "Todos" || (studentCourse && c.publico === studentCourse)
      );

      const unreadCount = relevantAll.filter((c) => !readSet.has(c.id)).length;
      if (comBadge) {
        comBadge.textContent = String(unreadCount);
        comBadge.classList.toggle("icon-hidden", unreadCount === 0);
      }

      const visible = relevantAll.filter((c) => {
        if (filterVal === "Todos") return c.publico === "Todos";
        if (filterVal === "meu-curso") return studentCourse && c.publico === studentCourse;
        return true;
      });

      visible.sort((a, b) => {
        if (Boolean(a.fixado) !== Boolean(b.fixado)) return a.fixado ? -1 : 1;
        return String(b.criadoEm || "").localeCompare(String(a.criadoEm || ""));
      });

      comListEl.innerHTML = "";
      if (visible.length === 0) {
        const empty = document.createElement("p");
        empty.className = "bolsao-field-hint";
        empty.textContent = "Nenhum comunicado publicado para este filtro ainda.";
        comListEl.appendChild(empty);
        return;
      }

      visible.forEach((com) => {
        const isRead = readSet.has(com.id);
        const card = document.createElement("article");
        card.className = `comunicado-card${com.fixado ? " comunicado-card--pinned" : ""}${isRead ? " comunicado-card--read" : ""}`;

        const metaRow = document.createElement("div");
        metaRow.className = "comunicado-card__meta";

        const catBadge = document.createElement("span");
        catBadge.className = "comunicado-tag";
        catBadge.textContent = com.categoria || "Comunicado Diário";
        metaRow.appendChild(catBadge);

        const pubBadge = document.createElement("span");
        pubBadge.className = "comunicado-tag comunicado-tag--audience";
        pubBadge.textContent = com.publico === "Todos" ? "Todos os alunos" : `Técnico em ${com.publico}`;
        metaRow.appendChild(pubBadge);

        if (com.fixado) {
          const pinBadge = document.createElement("span");
          pinBadge.className = "comunicado-tag comunicado-tag--pinned";
          pinBadge.textContent = "Fixado";
          metaRow.appendChild(pinBadge);
        }

        const dateEl = document.createElement("span");
        dateEl.className = "comunicado-card__date";
        dateEl.textContent = formatShortDateBR(com.criadoEm);
        metaRow.appendChild(dateEl);

        const titleEl = document.createElement("h3");
        titleEl.textContent = com.titulo;

        card.appendChild(metaRow);
        card.appendChild(titleEl);

        if (com.resumo) {
          const resEl = document.createElement("p");
          resEl.className = "comunicado-card__summary";
          resEl.textContent = com.resumo;
          card.appendChild(resEl);
        }

        const bodyEl = document.createElement("div");
        bodyEl.className = "comunicado-card__body";
        bodyEl.textContent = com.conteudo;
        card.appendChild(bodyEl);

        const footer = document.createElement("div");
        footer.className = "comunicado-card__footer";
        if (!isRead) {
          const readBtn = document.createElement("button");
          readBtn.type = "button";
          readBtn.className = "auth-text-link";
          readBtn.textContent = "Marcar como lido";
          readBtn.addEventListener("click", () => markComunicadoAsRead(com.id));
          footer.appendChild(readBtn);
        } else {
          const readStatus = document.createElement("span");
          readStatus.className = "form-hint";
          readStatus.textContent = "Lido";
          footer.appendChild(readStatus);
        }
        card.appendChild(footer);
        comListEl.appendChild(card);
      });
    }

    async function loadAndRenderComunicados() {
      if (!currentAuthUser || !currentAuthUser.emailVerified) return;
      if (comListEl) comListEl.textContent = "Carregando comunicados...";
      try {
        const snap = await db.collection("comunicados").orderBy("criadoEm", "desc").limit(60).get();
        comunicadosCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        renderComunicadosFeed();
      } catch (_err) {
        if (comListEl) {
          comListEl.textContent = "Não foi possível carregar os comunicados no momento.";
        }
      }
    }

    if (comFiltro) comFiltro.addEventListener("change", renderComunicadosFeed);
    if (comRefreshBtn) comRefreshBtn.addEventListener("click", loadAndRenderComunicados);

    // =========================================================================
    // REQUERIMENTOS + UPLOAD REAL NO FIREBASE STORAGE
    // =========================================================================
    function updateFileSlotUI(anexoId) {
      const input = document.getElementById(`sec-file-${anexoId}`);
      const slot = document.querySelector(`[data-anexo-id="${anexoId}"]`);
      const statusEl = document.getElementById(`sec-file-${anexoId}-status`);
      const actionsEl = document.getElementById(`sec-file-${anexoId}-actions`);
      const errEl = document.getElementById(`sec-file-${anexoId}-error`);
      if (!input || !statusEl) return;

      const file = input.files && input.files[0];
      if (!file) {
        statusEl.innerHTML = '<span class="secretaria-file-status__empty">Nenhum arquivo selecionado</span>';
        if (actionsEl) actionsEl.classList.add("icon-hidden");
        if (slot) slot.classList.remove("secretaria-upload-slot--filled");
        return;
      }

      const lowerName = (file.name || "").toLowerCase();
      const validExt = ALLOWED_EXTS.some((ext) => lowerName.endsWith(ext));
      const validMime = ALLOWED_MIMES.includes(file.type);
      if (!validExt || !validMime) {
        input.value = "";
        statusEl.textContent = "Arquivo recusado: formato inválido.";
        if (errEl) errEl.textContent = "Formato não aceito. Envie apenas PDF, JPG ou PNG.";
        if (actionsEl) actionsEl.classList.add("icon-hidden");
        if (slot) slot.classList.remove("secretaria-upload-slot--filled");
        return;
      }

      if (file.size > MAX_FILE_BYTES) {
        input.value = "";
        statusEl.textContent = "Arquivo recusado: arquivo muito grande.";
        if (errEl) errEl.textContent = "Arquivo excede o limite aceito para envio.";
        if (actionsEl) actionsEl.classList.add("icon-hidden");
        if (slot) slot.classList.remove("secretaria-upload-slot--filled");
        return;
      }

      if (errEl) errEl.textContent = "";
      statusEl.textContent = `Selecionado: ${file.name} (${formatFileSize(file.size)})`;
      if (actionsEl) actionsEl.classList.remove("icon-hidden");
      if (slot) slot.classList.add("secretaria-upload-slot--filled");
    }

    anexoIds.forEach((id) => {
      const inp = document.getElementById(`sec-file-${id}`);
      if (inp) inp.addEventListener("change", () => updateFileSlotUI(id));
    });

    document.querySelectorAll(".secretaria-file-btn[data-action][data-target]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const action = btn.getAttribute("data-action");
        const targetId = btn.getAttribute("data-target");
        const inp = targetId ? document.getElementById(targetId) : null;
        if (!inp) return;
        const anexoId = targetId.replace(/^sec-file-/, "");
        if (action === "replace") {
          inp.click();
        } else if (action === "remove") {
          inp.value = "";
          updateFileSlotUI(anexoId);
        }
      });
    });

    function syncTipoRequerimentoUI() {
      if (!secTipoReq || !secOutrosWrap || !secOutrosDesc) return;
      const isOutros = secTipoReq.value === "Outros";
      secOutrosWrap.classList.toggle("icon-hidden", !isOutros);
      secOutrosDesc.required = isOutros;
      if (!isOutros) {
        secOutrosDesc.value = "";
        setFieldError(secOutrosDesc, "sec-outros-descricao-error", "");
      }
    }

    function syncAnexosBySexo() {
      if (!secSexo || !secSlotReservista || !secFileReservista) return;
      const isMasc = secSexo.value === "Masculino";
      secSlotReservista.classList.toggle("icon-hidden", !isMasc);
      secFileReservista.required = isMasc;
      if (!isMasc) {
        secFileReservista.value = "";
        updateFileSlotUI("certificado_reservista");
        setFieldError(secFileReservista, "sec-file-certificado_reservista-error", "");
      }
      if (secAnexosCountTitle) {
        secAnexosCountTitle.textContent = isMasc
          ? "3. Anexos Obrigatórios (5 documentos — inclui Certificado de Reservista)"
          : secSexo.value === "Feminino"
          ? "3. Anexos Obrigatórios (4 documentos)"
          : "3. Anexos Obrigatórios (4 ou 5 documentos conforme o sexo)";
      }
    }

    if (secTipoReq) {
      if (Array.isArray(secConfig.tiposRequerimento)) {
        secTipoReq.innerHTML = '<option value="" disabled selected>Selecione o documento desejado...</option>';
        secConfig.tiposRequerimento.forEach((tipo) => {
          const opt = document.createElement("option");
          opt.value = tipo.valor;
          opt.textContent = tipo.rotulo;
          secTipoReq.appendChild(opt);
        });
      }
      secTipoReq.addEventListener("change", syncTipoRequerimentoUI);
      syncTipoRequerimentoUI();
    }

    if (secSexo) {
      secSexo.addEventListener("change", syncAnexosBySexo);
      syncAnexosBySexo();
    }

    if (secretariaForm) {
      secretariaForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (secHp && secHp.value.trim() !== "") return;
        hideAlert(secFormAlert);

        if (!currentAuthUser || !currentAuthUser.emailVerified) {
          showAlert(secFormAlert, "Faça login com um e-mail verificado para enviar requerimentos.", "error");
          return;
        }

        let firstBad = null;
        function markSec(el, errId, msg) {
          setFieldError(el, errId, msg);
          if (msg && !firstBad && el) firstBad = el;
        }

        const nomeVal = secNome ? secNome.value.trim() : "";
        markSec(secNome, "sec-nome-error", nomeVal.length < 5 || !nomeVal.includes(" ") ? "Informe seu nome completo." : "");

        const cpfVal = secCpf ? secCpf.value.trim() : "";
        const cpfDigits = onlyDigits(cpfVal);
        markSec(secCpf, "sec-cpf-error", !validateCPFDigits(cpfVal) ? "Informe um CPF válido (11 dígitos)." : "");

        const emailVal = secEmail ? secEmail.value.trim().toLowerCase() : "";
        markSec(secEmail, "sec-email-error", !isValidEmail(emailVal) ? "Informe um e-mail válido." : "");

        const sexoVal = secSexo ? secSexo.value : "";
        markSec(secSexo, "sec-sexo-error", sexoVal !== "Masculino" && sexoVal !== "Feminino" ? "Selecione o sexo conforme documento." : "");

        const cursoVal = secCurso ? secCurso.value : "";
        markSec(secCurso, "sec-curso-error", !ALLOWED_COURSES.includes(cursoVal) ? "Selecione um curso técnico válido." : "");

        const anoVal = secAnoConclusao ? parseInt(secAnoConclusao.value, 10) : NaN;
        const maxYear = new Date().getFullYear() + 5;
        markSec(
          secAnoConclusao,
          "sec-ano-conclusao-error",
          Number.isNaN(anoVal) || anoVal < 1970 || anoVal > maxYear ? `Informe um ano válido (1970 a ${maxYear}).` : ""
        );

        const tipoReqVal = secTipoReq ? secTipoReq.value : "";
        markSec(secTipoReq, "sec-tipo-requerimento-error", !tipoReqVal ? "Selecione o tipo de requerimento." : "");

        const outrosDescVal = secOutrosDesc ? secOutrosDesc.value.trim() : "";
        markSec(
          secOutrosDesc,
          "sec-outros-descricao-error",
          tipoReqVal === "Outros" && outrosDescVal.length < 5 ? "Descreva qual documento você está solicitando." : ""
        );

        const requiredIds =
          sexoVal === "Masculino"
            ? anexoIds
            : ["certidao_nascimento", "rg_cpf", "comprovante_residencia", "historico_escolar_anterior"];

        const filesToUpload = [];
        requiredIds.forEach((id) => {
          const inp = document.getElementById(`sec-file-${id}`);
          const file = inp && inp.files && inp.files[0];
          if (!file) {
            markSec(inp, `sec-file-${id}-error`, "Anexo obrigatório não selecionado.");
          } else {
            const cfgItem = (secConfig.anexos || []).find((a) => a.id === id);
            filesToUpload.push({
              id,
              rotulo: cfgItem ? cfgItem.rotulo : id,
              file
            });
          }
        });

        markSec(secLgpd, "sec-lgpd-error", !secLgpd || !secLgpd.checked ? "Confirme a autorização LGPD para prosseguir." : "");

        if (firstBad) {
          firstBad.focus();
          return;
        }

        if (!storage) {
          showAlert(secFormAlert, "Serviço de envio de arquivos indisponível no momento.", "error");
          return;
        }

        if (secSubmitBtn) {
          secSubmitBtn.disabled = true;
          secSubmitBtn.setAttribute("aria-busy", "true");
        }

        try {
          const protocolo = generateProtocolCode();
          const nowIso = new Date().toISOString();
          const cpfHash = await sha256Hex(cpfDigits);

          // 1. Upload real dos anexos no Firebase Storage (/requerimentos/{uid}/{protocolo}/...)
          const uploadedAnexos = [];
          for (const item of filesToUpload) {
            const ext = (item.file.name.split(".").pop() || "pdf").toLowerCase().replace(/[^a-z0-9]/g, "");
            const randomId = Math.random().toString(36).slice(2, 10);
            const storagePath = `requerimentos/${currentAuthUser.uid}/${protocolo}/${item.id}_${randomId}.${ext}`;
            const ref = storage.ref(storagePath);
            await ref.put(item.file, { contentType: item.file.type });
            uploadedAnexos.push({
              id: item.id,
              rotulo: item.rotulo,
              tamanhoBytes: item.file.size,
              storagePath
            });
          }

          // 2. Grava requerimento no Firestore vinculado ao UID do aluno
          const reqDoc = {
            uid: currentAuthUser.uid,
            protocolo,
            nome: nomeVal,
            email: emailVal,
            whatsapp: currentStudentProfile?.whatsapp || "",
            cpfHash,
            cpfMasked: maskCPFDisplay(cpfDigits),
            rgInformado: Boolean(secRg && secRg.value.trim()),
            sexo: sexoVal,
            unidade: "Bangu",
            curso: cursoVal,
            anoConclusao: anoVal,
            tipoRequerimento: tipoReqVal,
            outrosDescricao: outrosDescVal,
            status: "Recebido",
            observacaoSecretaria: "Requerimento recebido pela secretaria. Aguardando análise dos anexos.",
            anexos: uploadedAnexos,
            consentimentoLgpd: true,
            criadoEm: nowIso,
            atualizadoEm: nowIso
          };

          await db.collection("requerimentos").doc(protocolo).set(reqDoc);

          if (secProtocolNumber) secProtocolNumber.textContent = protocolo;
          if (secSummary) {
            secSummary.innerHTML = "";
            [
              ["Protocolo", protocolo],
              ["Unidade / Curso", `CTA – Unidade Bangu · Técnico em ${cursoVal}`],
              ["Ano de conclusão", String(anoVal)],
              ["Documento", tipoReqVal === "Outros" ? `Outros (${outrosDescVal})` : tipoReqVal],
              ["Anexos enviados", `${uploadedAnexos.length} arquivo(s)`],
              ["E-mail", emailVal]
            ].forEach(([k, v]) => {
              const row = document.createElement("div");
              const st = document.createElement("strong");
              st.textContent = `${k}: `;
              row.appendChild(st);
              row.appendChild(document.createTextNode(v));
              secSummary.appendChild(row);
            });
          }

          secretariaForm.classList.add("icon-hidden");
          if (secSuccess) {
            secSuccess.classList.remove("icon-hidden");
            secSuccess.focus();
            secSuccess.scrollIntoView({ behavior: "smooth", block: "center" });
          }
          await loadAndRenderMyProtocols();
        } catch (err) {
          console.error("Erro ao enviar requerimento:", err);
          showAlert(
            secFormAlert,
            "Não foi possível concluir o envio do requerimento e dos anexos. Verifique sua conexão ou tente novamente.",
            "error"
          );
        } finally {
          if (secSubmitBtn) {
            secSubmitBtn.disabled = false;
            secSubmitBtn.removeAttribute("aria-busy");
          }
        }
      });
    }

    if (secPrintBtn) secPrintBtn.addEventListener("click", () => window.print());
    if (secGoToConsultaBtn) {
      secGoToConsultaBtn.addEventListener("click", () => switchStudentAreaTab("consulta"));
    }
    if (secResetBtn && secretariaForm) {
      secResetBtn.addEventListener("click", () => {
        secretariaForm.reset();
        if (secUnidade) secUnidade.value = "Bangu";
        prefillStudentFormFields();
        anexoIds.forEach((id) => updateFileSlotUI(id));
        syncTipoRequerimentoUI();
        syncAnexosBySexo();
        if (secSuccess) secSuccess.classList.add("icon-hidden");
        secretariaForm.classList.remove("icon-hidden");
      });
    }

    // =========================================================================
    // MEUS PROTOCOLOS E ANEXOS (somente os próprios do aluno logado)
    // =========================================================================
    function renderProtocolDetailForStudent(record) {
      if (!consultaResultado || !record) return;
      if (consultaResProtocolo) consultaResProtocolo.textContent = record.protocolo;
      if (consultaResBadge) {
        consultaResBadge.textContent = record.status || "Recebido";
        consultaResBadge.className = `secretaria-status-badge ${getStatusBadgeClass(record.status)}`;
      }
      if (consultaResTimeline) {
        consultaResTimeline.querySelectorAll(".secretaria-status-step").forEach((li) => {
          li.classList.toggle("secretaria-status-step--current", li.getAttribute("data-status-step") === record.status);
        });
      }
      if (consultaResDetails) {
        consultaResDetails.innerHTML = "";
        [
          ["Status atual", record.status || "Recebido"],
          ["Unidade / Curso", `${record.unidade || "Bangu"} — Técnico em ${record.curso || "—"}`],
          [
            "Documento solicitado",
            record.tipoRequerimento === "Outros" && record.outrosDescricao
              ? `Outros (${record.outrosDescricao})`
              : record.tipoRequerimento || "—"
          ],
          ["Ano de conclusão", String(record.anoConclusao || "—")],
          ["Última atualização", formatDateBR(record.atualizadoEm || record.criadoEm)]
        ].forEach(([k, v]) => {
          const row = document.createElement("div");
          const s = document.createElement("strong");
          s.textContent = `${k}: `;
          row.appendChild(s);
          row.appendChild(document.createTextNode(v));
          consultaResDetails.appendChild(row);
        });
      }

      if (consultaResAnexosWrap && consultaResAnexosList) {
        consultaResAnexosList.innerHTML = "";
        const anexos = Array.isArray(record.anexos) ? record.anexos : [];
        if (anexos.length > 0 && storage) {
          anexos.forEach((anexo) => {
            const li = document.createElement("li");
            li.className = "secretaria-anexos-admin__item";
            const span = document.createElement("span");
            span.textContent = `${anexo.rotulo || "Anexo"} (${formatFileSize(anexo.tamanhoBytes)})`;
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "secretaria-signed-btn";
            btn.textContent = "Abrir meu anexo";
            btn.addEventListener("click", async () => {
              btn.disabled = true;
              btn.textContent = "Abrindo...";
              try {
                const url = await storage.ref(anexo.storagePath).getDownloadURL();
                window.open(url, "_blank", "noopener,noreferrer");
              } catch (_err) {
                showAlert(consultaAlert, "Não foi possível abrir este anexo agora.", "error");
              } finally {
                btn.disabled = false;
                btn.textContent = "Abrir meu anexo";
              }
            });
            li.appendChild(span);
            li.appendChild(btn);
            consultaResAnexosList.appendChild(li);
          });
          consultaResAnexosWrap.classList.remove("icon-hidden");
        } else {
          consultaResAnexosWrap.classList.add("icon-hidden");
        }
      }

      if (consultaResObs) {
        consultaResObs.textContent =
          record.observacaoSecretaria || "Seu requerimento segue em atendimento pela secretaria.";
      }
      consultaResultado.classList.remove("icon-hidden");
      consultaResultado.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    async function loadAndRenderMyProtocols() {
      if (!currentAuthUser || !currentAuthUser.emailVerified) return;
      if (!meusProtocolosBox || !meusProtocolosList) return;

      meusProtocolosBox.classList.remove("icon-hidden");
      meusProtocolosList.textContent = "Carregando seus protocolos...";
      try {
        const snap = await db.collection("requerimentos").where("uid", "==", currentAuthUser.uid).get();
        myProtocolsCache = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => String(b.criadoEm || "").localeCompare(String(a.criadoEm || "")));

        meusProtocolosList.innerHTML = "";
        if (myProtocolsCache.length === 0) {
          const empty = document.createElement("p");
          empty.className = "bolsao-field-hint";
          empty.textContent = "Você ainda não abriu nenhum requerimento na sua conta.";
          meusProtocolosList.appendChild(empty);
          return;
        }

        myProtocolsCache.forEach((item) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "secretaria-req-item";

          const top = document.createElement("div");
          top.className = "secretaria-req-item__top";
          const code = document.createElement("span");
          code.className = "secretaria-req-item__protocol";
          code.textContent = item.protocolo;
          const badge = document.createElement("span");
          badge.className = `secretaria-status-badge ${getStatusBadgeClass(item.status)}`;
          badge.textContent = item.status;
          top.appendChild(code);
          top.appendChild(badge);

          const meta = document.createElement("div");
          meta.className = "secretaria-req-item__meta";
          meta.textContent = `${item.unidade} · ${item.curso} · ${item.tipoRequerimento} · ${formatShortDateBR(item.criadoEm)}`;

          btn.appendChild(top);
          btn.appendChild(meta);
          btn.addEventListener("click", () => {
            hideAlert(consultaAlert);
            renderProtocolDetailForStudent(item);
          });
          meusProtocolosList.appendChild(btn);
        });
      } catch (_err) {
        meusProtocolosList.textContent = "Não foi possível carregar seus protocolos no momento.";
      }
    }

    if (consultaForm) {
      consultaForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (consultaHp && consultaHp.value.trim() !== "") return;
        hideAlert(consultaAlert);

        if (!currentAuthUser || !currentAuthUser.emailVerified) {
          showAlert(consultaAlert, "Faça login na Área do Aluno para consultar seus protocolos.", "error");
          return;
        }

        const protVal = consultaProtocolo ? consultaProtocolo.value.trim().toUpperCase() : "";
        const cpfVal = consultaCpf ? consultaCpf.value.trim() : "";

        if (!/^CTA-\d{4}-\d{6}$/.test(protVal)) {
          setFieldError(consultaProtocolo, "consulta-protocolo-error", "Informe o protocolo no formato CTA-AAAA-000001.");
          return;
        }
        setFieldError(consultaProtocolo, "consulta-protocolo-error", "");

        if (!validateCPFDigits(cpfVal)) {
          setFieldError(consultaCpf, "consulta-cpf-error", "Informe um CPF válido.");
          return;
        }
        setFieldError(consultaCpf, "consulta-cpf-error", "");

        const targetHash = await sha256Hex(onlyDigits(cpfVal));
        const match = myProtocolsCache.find(
          (r) => r.protocolo === protVal && r.cpfHash === targetHash && r.uid === currentAuthUser.uid
        );

        if (!match) {
          if (consultaResultado) consultaResultado.classList.add("icon-hidden");
          showAlert(
            consultaAlert,
            "Protocolo não encontrado na sua conta. Por segurança, cada aluno só pode consultar os próprios protocolos.",
            "error"
          );
          return;
        }

        renderProtocolDetailForStudent(match);
      });
    }

    function prefillStudentFormFields() {
      if (!currentStudentProfile) return;
      if (secNome && !secNome.value) secNome.value = currentStudentProfile.nome || "";
      if (secEmail && !secEmail.value) secEmail.value = currentStudentProfile.email || "";
      if (secUnidade) secUnidade.value = "Bangu";
      if (secCurso && currentStudentProfile.curso && !secCurso.value) {
        secCurso.value = currentStudentProfile.curso;
      }
    }

    async function openStudentPrivateArea(user) {
      currentAuthUser = user;
      try {
        const snap = await db.collection("usuarios_alunos").doc(user.uid).get();
        currentStudentProfile = snap.exists
          ? snap.data()
          : {
              uid: user.uid,
              nome: user.displayName || "Aluno",
              email: user.email || "",
              unidade: "Bangu",
              curso: "",
              newsletterOptIn: true
            };
      } catch (_err) {
        currentStudentProfile = {
          uid: user.uid,
          nome: "Aluno",
          email: user.email || "",
          unidade: "Bangu",
          curso: "",
          newsletterOptIn: true
        };
      }

      if (authGate) authGate.classList.add("icon-hidden");
      if (verifyGate) verifyGate.classList.add("icon-hidden");
      if (privateArea) privateArea.classList.remove("icon-hidden");

      if (alunoLogadoNome) alunoLogadoNome.textContent = currentStudentProfile.nome || user.email;
      if (alunoLogadoResumo) {
        const cursoText = currentStudentProfile.curso ? `Técnico em ${currentStudentProfile.curso}` : "CTA Escola Técnica";
        alunoLogadoResumo.textContent = `CTA – Unidade Bangu · ${cursoText}`;
      }

      updateNewsletterUI();
      prefillStudentFormFields();

      const params = new URLSearchParams(window.location.search);
      const aba = params.get("aba");
      if (aba === "consulta" || window.location.hash === "#consultar-protocolo") {
        switchStudentAreaTab("consulta");
      } else if (aba === "requerimento") {
        switchStudentAreaTab("requerimento");
      } else {
        switchStudentAreaTab("comunicados");
      }

      // Carrega protocolos em paralelo para manter pronto
      loadAndRenderMyProtocols();
    }

    function showLoggedOutStudentUI() {
      currentAuthUser = null;
      currentStudentProfile = null;
      myProtocolsCache = [];
      comunicadosCache = [];
      if (privateArea) privateArea.classList.add("icon-hidden");
      if (verifyGate) verifyGate.classList.add("icon-hidden");
      if (authGate) authGate.classList.remove("icon-hidden");
      if (meusProtocolosList) meusProtocolosList.innerHTML = "";
      if (comListEl) comListEl.innerHTML = "";
      if (consultaResultado) consultaResultado.classList.add("icon-hidden");
    }

    auth.onAuthStateChanged(async (user) => {
      if (isRegisteringStudent) return;
      if (!user || user.isAnonymous) {
        showLoggedOutStudentUI();
        return;
      }
      if (!user.emailVerified) {
        currentAuthUser = user;
        renderVerifyGate(user);
        return;
      }
      await openStudentPrivateArea(user);
    });
  }

  // =========================================================================
  // 5. ÁREA DA COORDENAÇÃO (painel-secretaria.html)
  // =========================================================================
  if (isStaffPage) {
    const loginCard = document.getElementById("painel-login-card");
    const dashboard = document.getElementById("painel-dashboard");
    const loginForm = document.getElementById("painel-login-form");
    const emailInput = document.getElementById("painel-email");
    const senhaInput = document.getElementById("painel-senha");
    const loginAlert = document.getElementById("painel-login-alert");
    const loginBtn = document.getElementById("painel-login-btn");

    const forgotToggleBtn = document.getElementById("painel-forgot-toggle-btn");
    const resetBox = document.getElementById("painel-reset-box");
    const resetForm = document.getElementById("painel-reset-form");
    const resetEmailInput = document.getElementById("painel-reset-email");
    const resetFeedback = document.getElementById("painel-reset-feedback");
    const resetCancelBtn = document.getElementById("painel-reset-cancel-btn");
    const resetSubmitBtn = document.getElementById("painel-reset-submit-btn");

    const userEmailEl = document.getElementById("painel-user-email");
    const exportCsvBtn = document.getElementById("painel-export-csv-btn");
    const exportJsonBtn = document.getElementById("painel-export-json-btn");
    const refreshBtn = document.getElementById("painel-refresh-btn");
    const logoutBtn = document.getElementById("painel-logout-btn");

    const filtroProtocolo = document.getElementById("filtro-protocolo");
    const filtroStatus = document.getElementById("filtro-status");
    const filtroUnidade = document.getElementById("filtro-unidade");
    const listaEl = document.getElementById("painel-lista-requerimentos");
    const totalCountEl = document.getElementById("painel-total-count");
    const detalheEmpty = document.getElementById("painel-detalhe-empty");
    const detalheContent = document.getElementById("painel-detalhe-content");
    const detalheProtocolo = document.getElementById("detalhe-protocolo");
    const detalheStatusBadge = document.getElementById("detalhe-status-badge");
    const detalheDadosResumo = document.getElementById("detalhe-dados-resumo");
    const detalheAnexosList = document.getElementById("detalhe-anexos-list");
    const statusForm = document.getElementById("painel-status-form");
    const novoStatusSel = document.getElementById("painel-novo-status");
    const statusObsInput = document.getElementById("painel-status-obs");
    const statusFeedback = document.getElementById("painel-status-feedback");
    const salvarStatusBtn = document.getElementById("painel-salvar-status-btn");

    // Comunicados / Newsletter (Coordenação)
    const comForm = document.getElementById("painel-comunicado-form");
    const comFeedback = document.getElementById("painel-comunicado-feedback");
    const comTitulo = document.getElementById("com-titulo");
    const comPublico = document.getElementById("com-publico");
    const comCategoria = document.getElementById("com-categoria");
    const comResumo = document.getElementById("com-resumo");
    const comConteudo = document.getElementById("com-conteudo");
    const comFixado = document.getElementById("com-fixado");
    const comPublishBtn = document.getElementById("painel-publicar-comunicado-btn");
    const comCountEl = document.getElementById("painel-comunicados-count");
    const comAdminList = document.getElementById("painel-comunicados-list");

    const comuForm = document.getElementById("painel-comunidade-form");
    const comuTituloInput = document.getElementById("comu-titulo");
    const comuCategoriaSel = document.getElementById("comu-categoria");
    const comuResumoInput = document.getElementById("comu-resumo");
    const comuConteudoInput = document.getElementById("comu-conteudo");
    const comuFotoInput = document.getElementById("comu-foto");
    const comuFotoPreviewWrap = document.getElementById("comu-foto-preview-wrap");
    const comuFotoPreviewImg = document.getElementById("comu-foto-preview");
    const comuFotoClearBtn = document.getElementById("comu-foto-clear");
    const comuFixadoInput = document.getElementById("comu-fixado");
    const comuSubmitBtn = document.getElementById("painel-publicar-comunidade-btn");
    const comuFeedback = document.getElementById("painel-comunidade-feedback");
    const comuCountEl = document.getElementById("painel-comunidade-count");
    const comuAdminList = document.getElementById("painel-comunidade-list");

    const newsletterCountEl = document.getElementById("db-newsletter-count");
    const newsletterListEl = document.getElementById("db-newsletter-list");
    const copyNewsletterBtn = document.getElementById("painel-copy-newsletter-btn");
    const exportNewsletterBtn = document.getElementById("painel-export-newsletter-btn");

    const dbInscricoesCount = document.getElementById("db-inscricoes-count");
    const dbInscricoesList = document.getElementById("db-inscricoes-list");
    const exportInscricoesBtn = document.getElementById("painel-export-inscricoes-btn");
    const inscBuscaInput = document.getElementById("painel-insc-busca");
    const inscFiltroStatusSelect = document.getElementById("painel-insc-filtro-status");
    const inscFeedbackEl = document.getElementById("painel-insc-feedback");

    const dbAlunosCount = document.getElementById("db-alunos-count");
    const dbAlunosList = document.getElementById("db-alunos-list");
    const dbBolsaoCount = document.getElementById("db-bolsao-count");
    const dbBolsaoList = document.getElementById("db-bolsao-list");

    let isVerifiedStaff = false;
    let staffUser = null;
    let staffProfile = null;
    let staffReqs = [];
    let staffInscricoes = [];
    let staffAlunos = [];
    let staffBolsao = [];
    let staffComunicados = [];
    let staffComunidadePosts = [];
    let selectedProtocol = "";
    let inactivityTimer = null;

    function clearStaffMemoryAndUI() {
      isVerifiedStaff = false;
      staffUser = null;
      staffProfile = null;
      staffReqs = [];
      staffInscricoes = [];
      staffAlunos = [];
      staffBolsao = [];
      staffComunicados = [];
      staffComunidadePosts = [];
      selectedProtocol = "";

      if (inactivityTimer) {
        clearTimeout(inactivityTimer);
        inactivityTimer = null;
      }

      if (listaEl) listaEl.innerHTML = "";
      if (totalCountEl) totalCountEl.textContent = "0";
      if (detalheDadosResumo) detalheDadosResumo.innerHTML = "";
      if (detalheAnexosList) detalheAnexosList.innerHTML = "";
      if (detalheContent) detalheContent.classList.add("icon-hidden");
      if (detalheEmpty) detalheEmpty.classList.remove("icon-hidden");
      if (comAdminList) comAdminList.innerHTML = "";
      if (comCountEl) comCountEl.textContent = "0";
      if (comuAdminList) comuAdminList.innerHTML = "";
      if (comuCountEl) comuCountEl.textContent = "0";
      if (newsletterListEl) newsletterListEl.innerHTML = "";
      if (newsletterCountEl) newsletterCountEl.textContent = "0";
      if (dbInscricoesList) dbInscricoesList.innerHTML = "";
      if (dbInscricoesCount) dbInscricoesCount.textContent = "0";
      if (inscFeedbackEl) {
        inscFeedbackEl.textContent = "";
        inscFeedbackEl.classList.add("icon-hidden");
      }
      if (dbAlunosList) dbAlunosList.innerHTML = "";
      if (dbAlunosCount) dbAlunosCount.textContent = "0";
      if (dbBolsaoList) dbBolsaoList.innerHTML = "";
      if (dbBolsaoCount) dbBolsaoCount.textContent = "0";

      if (dashboard) {
        dashboard.classList.add("icon-hidden");
        dashboard.hidden = true;
        dashboard.style.setProperty("display", "none", "important");
      }
      if (loginCard) {
        loginCard.classList.remove("icon-hidden");
        loginCard.hidden = false;
        loginCard.style.setProperty("display", "block", "important");
      }
    }

    function resetStaffInactivityTimer() {
      if (!isVerifiedStaff) return;
      if (inactivityTimer) clearTimeout(inactivityTimer);
      inactivityTimer = setTimeout(async () => {
        if (!isVerifiedStaff) return;
        clearStaffMemoryAndUI();
        try {
          await auth.signOut();
        } catch (_e) {
          // ignore
        }
        showAlert(
          loginAlert,
          "Sessão encerrada automaticamente por inatividade (15 minutos). Faça login novamente para continuar.",
          "warning"
        );
      }, STAFF_INACTIVITY_MS);
    }

    ["mousemove", "keydown", "click", "scroll", "touchstart"].forEach((evt) => {
      window.addEventListener(evt, () => {
        if (isVerifiedStaff) resetStaffInactivityTimer();
      }, { passive: true });
    });

    // Recuperação de senha da Coordenação
    if (forgotToggleBtn && resetBox) {
      forgotToggleBtn.addEventListener("click", () => {
        resetBox.classList.toggle("icon-hidden");
        hideAlert(resetFeedback);
        if (!resetBox.classList.contains("icon-hidden") && resetEmailInput && emailInput) {
          if (emailInput.value.trim()) resetEmailInput.value = emailInput.value.trim();
          resetEmailInput.focus();
        }
      });
    }

    if (resetCancelBtn && resetBox) {
      resetCancelBtn.addEventListener("click", () => {
        resetBox.classList.add("icon-hidden");
        hideAlert(resetFeedback);
      });
    }

    if (resetForm) {
      resetForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        hideAlert(resetFeedback);
        const em = resetEmailInput ? resetEmailInput.value.trim() : "";
        if (!isValidEmail(em)) {
          showAlert(resetFeedback, "Informe um e-mail institucional válido.", "error");
          return;
        }
        if (resetSubmitBtn) resetSubmitBtn.disabled = true;
        try {
          await auth.sendPasswordResetEmail(em);
        } catch (_e) {
          // Mensagem neutra intencional
        } finally {
          if (resetSubmitBtn) resetSubmitBtn.disabled = false;
        }
        showAlert(
          resetFeedback,
          "Se houver uma conta institucional ativa com este e-mail, enviamos um link para redefinição de senha.",
          "success"
        );
      });
    }

    // Login da Coordenação (100% Firebase Auth + equipe_secretaria/{uid} validado no servidor)
    if (loginForm) {
      loginForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        hideAlert(loginAlert);

        const lock = checkLoginLock("staff");
        if (lock.locked) {
          showAlert(loginAlert, lock.message, "error");
          return;
        }

        const emVal = emailInput ? emailInput.value.trim().toLowerCase() : "";
        const pwVal = senhaInput ? senhaInput.value : "";

        let bad = false;
        if (!isValidEmail(emVal)) {
          setFieldError(emailInput, "painel-email-error", "Informe seu e-mail institucional.");
          bad = true;
        } else {
          setFieldError(emailInput, "painel-email-error", "");
        }

        if (!pwVal || pwVal.length < 8) {
          setFieldError(senhaInput, "painel-senha-error", "Informe sua senha (mínimo 8 caracteres).");
          bad = true;
        } else {
          setFieldError(senhaInput, "painel-senha-error", "");
        }

        if (bad) return;

        if (loginBtn) {
          loginBtn.disabled = true;
          loginBtn.setAttribute("aria-busy", "true");
        }

        try {
          const cred = await auth.signInWithEmailAndPassword(emVal, pwVal);
          const staffDoc = await db.collection("equipe_secretaria").doc(cred.user.uid).get();
          if (!staffDoc.exists || staffDoc.data().ativo !== true) {
            await auth.signOut();
            recordFailedLogin("staff");
            showAlert(loginAlert, "Dados incorretos ou conta sem permissão de acesso ao painel.", "error");
            return;
          }
          clearFailedLogins("staff");
          loginForm.reset();
        } catch (err) {
          const code = err && err.code ? err.code : "";
          if (code === "auth/too-many-requests") {
            showAlert(loginAlert, "Muitas tentativas em sequência. Aguarde alguns minutos e tente novamente.", "error");
          } else {
            const res = recordFailedLogin("staff");
            if (res.lockedUntil) {
              showAlert(loginAlert, "Muitas tentativas incorretas. Aguarde 5 minutos antes de tentar novamente.", "error");
            } else {
              showAlert(loginAlert, "Dados incorretos ou conta sem permissão de acesso ao painel.", "error");
            }
          }
        } finally {
          if (loginBtn) {
            loginBtn.disabled = false;
            loginBtn.removeAttribute("aria-busy");
          }
        }
      });
    }

    function syncFiltroUnidadeOptions(reqs) {
      if (!filtroUnidade) return;
      const currentVal = filtroUnidade.value;
      const existing = new Set(Array.from(filtroUnidade.options).map((o) => o.value));
      reqs.forEach((item) => {
        const u = String(item.unidade || "").trim();
        if (u && !existing.has(u)) {
          const opt = document.createElement("option");
          opt.value = u;
          opt.textContent = `${u} (histórico)`;
          filtroUnidade.appendChild(opt);
          existing.add(u);
        }
      });
      if (currentVal && existing.has(currentVal)) filtroUnidade.value = currentVal;
    }

    function renderStaffReqsList() {
      if (!isVerifiedStaff || !listaEl) return;
      syncFiltroUnidadeOptions(staffReqs);

      const q = filtroProtocolo ? filtroProtocolo.value.trim().toLowerCase() : "";
      const st = filtroStatus ? filtroStatus.value : "";
      const un = filtroUnidade ? filtroUnidade.value : "";

      const filtered = staffReqs.filter((item) => {
        if (st && item.status !== st) return false;
        if (un && item.unidade !== un) return false;
        if (q) {
          const hay = `${item.protocolo} ${item.nome} ${item.curso} ${item.tipoRequerimento} ${item.anoConclusao}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      if (totalCountEl) totalCountEl.textContent = String(filtered.length);
      listaEl.innerHTML = "";

      if (filtered.length === 0) {
        const empty = document.createElement("p");
        empty.className = "bolsao-field-hint";
        empty.textContent = "Nenhum requerimento encontrado para os filtros selecionados.";
        listaEl.appendChild(empty);
        return;
      }

      filtered.forEach((item) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `secretaria-req-item${item.protocolo === selectedProtocol ? " secretaria-req-item--active" : ""}`;

        const top = document.createElement("div");
        top.className = "secretaria-req-item__top";
        const pSpan = document.createElement("span");
        pSpan.className = "secretaria-req-item__protocol";
        pSpan.textContent = item.protocolo;
        const bSpan = document.createElement("span");
        bSpan.className = `secretaria-status-badge ${getStatusBadgeClass(item.status)}`;
        bSpan.textContent = item.status || "Recebido";
        top.appendChild(pSpan);
        top.appendChild(bSpan);

        const meta = document.createElement("div");
        meta.className = "secretaria-req-item__meta";
        meta.textContent = `${item.nome || "Aluno"} · ${item.unidade || "—"} · ${item.curso || "—"} · ${item.tipoRequerimento || "—"}`;

        btn.appendChild(top);
        btn.appendChild(meta);
        btn.addEventListener("click", () => {
          selectedProtocol = item.protocolo;
          renderStaffReqsList();
          renderStaffReqDetail(item);
        });
        listaEl.appendChild(btn);
      });
    }

    function renderStaffReqDetail(item) {
      if (!isVerifiedStaff || !detalheEmpty || !detalheContent) return;
      detalheEmpty.classList.add("icon-hidden");
      detalheContent.classList.remove("icon-hidden");
      hideAlert(statusFeedback);

      if (detalheProtocolo) detalheProtocolo.textContent = item.protocolo;
      if (detalheStatusBadge) {
        detalheStatusBadge.textContent = item.status || "Recebido";
        detalheStatusBadge.className = `secretaria-status-badge ${getStatusBadgeClass(item.status)}`;
      }

      if (detalheDadosResumo) {
        detalheDadosResumo.innerHTML = "";
        [
          ["Aluno(a)", item.nome || "—"],
          ["CPF (mascarado)", item.cpfMasked || "***.***.***-**"],
          ["E-mail", item.email || "—"],
          ["WhatsApp", item.whatsapp || "—"],
          ["Sexo conforme documento", item.sexo || "—"],
          ["Unidade / Curso", `${item.unidade || "—"} — Técnico em ${item.curso || "—"}`],
          ["Ano de conclusão", String(item.anoConclusao || "—")],
          [
            "Tipo de requerimento",
            item.tipoRequerimento === "Outros" && item.outrosDescricao
              ? `Outros (${item.outrosDescricao})`
              : item.tipoRequerimento || "—"
          ],
          ["Última atualização", formatDateBR(item.atualizadoEm || item.criadoEm)]
        ].forEach(([k, v]) => {
          const row = document.createElement("div");
          const s = document.createElement("strong");
          s.textContent = `${k}: `;
          row.appendChild(s);
          row.appendChild(document.createTextNode(v));
          detalheDadosResumo.appendChild(row);
        });
      }

      if (detalheAnexosList) {
        detalheAnexosList.innerHTML = "";
        const anexos = Array.isArray(item.anexos) ? item.anexos : [];
        if (anexos.length === 0) {
          const li = document.createElement("li");
          li.className = "bolsao-field-hint";
          li.textContent = "Nenhum anexo registrado neste protocolo.";
          detalheAnexosList.appendChild(li);
        } else {
          anexos.forEach((anexo) => {
            const li = document.createElement("li");
            li.className = "secretaria-anexos-admin__item";

            const span = document.createElement("span");
            span.textContent = `${anexo.rotulo || "Anexo"} (${formatFileSize(anexo.tamanhoBytes)})`;

            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "secretaria-signed-btn";
            btn.textContent = "Abrir Anexo";
            btn.addEventListener("click", async () => {
              if (!isVerifiedStaff || !storage || !anexo.storagePath) return;
              btn.disabled = true;
              btn.textContent = "Abrindo...";
              try {
                const url = await storage.ref(anexo.storagePath).getDownloadURL();
                window.open(url, "_blank", "noopener,noreferrer");
              } catch (_err) {
                showAlert(statusFeedback, "Não foi possível abrir o arquivo deste protocolo.", "error");
              } finally {
                btn.disabled = false;
                btn.textContent = "Abrir Anexo";
              }
            });

            li.appendChild(span);
            li.appendChild(btn);
            detalheAnexosList.appendChild(li);
          });
        }
      }

      if (novoStatusSel) novoStatusSel.value = item.status || "Recebido";
      if (statusObsInput) statusObsInput.value = item.observacaoSecretaria || "";
    }

    function renderStaffComunicadosAndNewsletter() {
      if (!isVerifiedStaff) return;

      // Comunicados publicados
      if (comCountEl) comCountEl.textContent = String(staffComunicados.length);
      if (comAdminList) {
        comAdminList.innerHTML = "";
        if (staffComunicados.length === 0) {
          const empty = document.createElement("p");
          empty.className = "bolsao-field-hint";
          empty.textContent = "Nenhum comunicado publicado ainda.";
          comAdminList.appendChild(empty);
        } else {
          staffComunicados.forEach((com) => {
            const item = document.createElement("div");
            item.className = "comunicado-admin-item";

            const info = document.createElement("div");
            const title = document.createElement("strong");
            title.textContent = `${com.fixado ? "[Fixado] " : ""}${com.titulo}`;
            const meta = document.createElement("span");
            meta.className = "form-hint";
            meta.textContent = `${formatShortDateBR(com.criadoEm)} · ${com.categoria || "Comunicado"} · Público: ${com.publico}`;
            info.appendChild(title);
            info.appendChild(document.createElement("br"));
            info.appendChild(meta);

            const delBtn = document.createElement("button");
            delBtn.type = "button";
            delBtn.className = "secretaria-logout-btn";
            delBtn.textContent = "Excluir";
            delBtn.addEventListener("click", async () => {
              if (!isVerifiedStaff) return;
              if (!window.confirm(`Deseja excluir o comunicado "${com.titulo}"?`)) return;
              delBtn.disabled = true;
              try {
                await db.collection("comunicados").doc(com.id).delete();
                staffComunicados = staffComunicados.filter((c) => c.id !== com.id);
                renderStaffComunicadosAndNewsletter();
                showAlert(comFeedback, "Comunicado excluído.", "success");
              } catch (_err) {
                showAlert(comFeedback, "Não foi possível excluir o comunicado.", "error");
              } finally {
                delBtn.disabled = false;
              }
            });

            item.appendChild(info);
            item.appendChild(delBtn);
            comAdminList.appendChild(item);
          });
        }
      }

      // Inscritos na Newsletter
      const subscribers = staffAlunos.filter((a) => a.newsletterOptIn !== false && a.email);
      if (newsletterCountEl) newsletterCountEl.textContent = String(subscribers.length);
      if (newsletterListEl) {
        newsletterListEl.innerHTML = "";
        if (subscribers.length === 0) {
          newsletterListEl.textContent = "Nenhum aluno inscrito na newsletter ainda.";
        } else {
          subscribers.forEach((al) => {
            const row = document.createElement("div");
            row.textContent = `${al.nome || "Aluno"} · ${al.email} · ${al.whatsapp || "sem WhatsApp"} · ${al.curso || "—"}`;
            newsletterListEl.appendChild(row);
          });
        }
      }
    }

    const INSCRICAO_STATUS_OPTIONS = [
      "Pendente de Contato",
      "Em atendimento",
      "Matriculado",
      "Sem interesse"
    ];

    function renderStaffInscricoesList() {
      if (!isVerifiedStaff || !dbInscricoesList) return;
      const termo = String(inscBuscaInput?.value || "").trim().toLowerCase();
      const statusFiltro = String(inscFiltroStatusSelect?.value || "").trim();

      const filtradas = staffInscricoes.filter((ins) => {
        const st = ins.status || "Pendente de Contato";
        if (statusFiltro && st !== statusFiltro) return false;
        if (!termo) return true;
        const alvo = [
          ins.nome,
          ins.email,
          ins.telefone,
          ins.curso,
          ins.segmento,
          ins.comoConheceu,
          ins.responsavelNome,
          ins.responsavelCpf,
          ins.alunoCpf,
          ins.responsavelWhatsapp,
          ins.responsavelCep
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        return alvo.includes(termo);
      });

      if (dbInscricoesCount) {
        dbInscricoesCount.textContent =
          filtradas.length === staffInscricoes.length
            ? String(staffInscricoes.length)
            : `${filtradas.length} de ${staffInscricoes.length}`;
      }

      dbInscricoesList.innerHTML = "";
      if (filtradas.length === 0) {
        const empty = document.createElement("p");
        empty.className = "form-hint";
        empty.textContent =
          staffInscricoes.length === 0
            ? "Nenhuma pré-inscrição recebida pelo site ainda."
            : "Nenhuma pré-inscrição encontrada com os filtros selecionados.";
        dbInscricoesList.appendChild(empty);
        return;
      }

      filtradas.forEach((ins) => {
        const item = document.createElement("div");
        item.className = "inscricao-admin-item";

        const info = document.createElement("div");
        info.className = "inscricao-admin-item__meta";

        const titleLine = document.createElement("strong");
        const cursoOuSeg = ins.curso || ins.segmento || "Sem curso técnico";
        titleLine.textContent = `${ins.nome || "Interessado"} — ${cursoOuSeg}`;

        const subLine = document.createElement("span");
        const dataTxt = formatDateBR(ins.criadoEm);
        const segTxt = ins.segmento && ins.curso ? ` · ${ins.segmento}` : "";
        const telTxt = ins.telefone ? ` · ${ins.telefone}` : "";
        subLine.textContent = `${dataTxt} · ${ins.email || "—"}${telTxt} · ${ins.unidade || "Bangu"}${segTxt}`;

        info.appendChild(titleLine);
        info.appendChild(subLine);

        if (ins.responsavelNome) {
          const extraAluno = document.createElement("div");
          extraAluno.className = "inscricao-admin-item__extra";
          extraAluno.textContent = `Aluno: CPF ${ins.alunoCpf || "—"} · Nasc. ${ins.alunoNascimento || "—"} · WhatsApp ${ins.alunoWhatsapp || ins.telefone || "—"}`;
          info.appendChild(extraAluno);

          const extraResp = document.createElement("div");
          extraResp.className = "inscricao-admin-item__extra";
          extraResp.textContent = `Resp. Financeiro: ${ins.responsavelNome} · CPF ${ins.responsavelCpf || "—"} · Nasc. ${ins.responsavelNascimento || "—"} · WhatsApp ${ins.responsavelWhatsapp || "—"} · ${ins.responsavelEmail || "—"} · CEP ${ins.responsavelCep || "—"} · ${ins.responsavelEndereco || "—"}`;
          info.appendChild(extraResp);
        }

        const actions = document.createElement("div");
        actions.className = "inscricao-admin-item__actions";

        const telDigits = onlyDigits(ins.alunoWhatsapp || ins.telefone || "");
        if (telDigits.length >= 10) {
          const wppLink = document.createElement("a");
          wppLink.className = "button button--ghost-navy";
          wppLink.href = `https://wa.me/55${telDigits}`;
          wppLink.target = "_blank";
          wppLink.rel = "noopener noreferrer";
          wppLink.textContent = ins.responsavelWhatsapp ? "WhatsApp Aluno" : "WhatsApp";
          actions.appendChild(wppLink);
        }

        const respTelDigits = onlyDigits(ins.responsavelWhatsapp || "");
        if (respTelDigits.length >= 10) {
          const respWppLink = document.createElement("a");
          respWppLink.className = "button button--ghost-navy";
          respWppLink.href = `https://wa.me/55${respTelDigits}`;
          respWppLink.target = "_blank";
          respWppLink.rel = "noopener noreferrer";
          respWppLink.textContent = "WhatsApp Resp.";
          actions.appendChild(respWppLink);
        }

        const statusSelect = document.createElement("select");
        statusSelect.className = "form-select inscricao-status-select";
        statusSelect.setAttribute("aria-label", `Status de atendimento de ${ins.nome || "interessado"}`);
        const currentStatus = ins.status || "Pendente de Contato";
        const opts = INSCRICAO_STATUS_OPTIONS.includes(currentStatus)
          ? INSCRICAO_STATUS_OPTIONS
          : [currentStatus, ...INSCRICAO_STATUS_OPTIONS];
        opts.forEach((st) => {
          const opt = document.createElement("option");
          opt.value = st;
          opt.textContent = st;
          if (st === currentStatus) opt.selected = true;
          statusSelect.appendChild(opt);
        });

        statusSelect.addEventListener("change", async () => {
          if (!isVerifiedStaff || !ins.id) return;
          const novoStatus = statusSelect.value;
          statusSelect.disabled = true;
          try {
            await db.collection("inscricoes").doc(ins.id).update({ status: novoStatus });
            ins.status = novoStatus;
            if (inscFeedbackEl) {
              inscFeedbackEl.className = "bolsao-alert bolsao-alert--success";
              inscFeedbackEl.textContent = `Status de ${ins.nome || "interessado"} atualizado para "${novoStatus}".`;
            }
          } catch (err) {
            console.error("Erro ao atualizar status da inscrição:", err);
            statusSelect.value = ins.status || "Pendente de Contato";
            if (inscFeedbackEl) {
              inscFeedbackEl.className = "bolsao-alert bolsao-alert--error";
              inscFeedbackEl.textContent = "Não foi possível atualizar o status no momento.";
            }
          } finally {
            statusSelect.disabled = false;
          }
        });

        actions.appendChild(statusSelect);
        item.appendChild(info);
        item.appendChild(actions);
        dbInscricoesList.appendChild(item);
      });
    }

    if (inscBuscaInput) {
      inscBuscaInput.addEventListener("input", renderStaffInscricoesList);
    }
    if (inscFiltroStatusSelect) {
      inscFiltroStatusSelect.addEventListener("change", renderStaffInscricoesList);
    }

    function renderStaffDatabaseTables() {
      if (!isVerifiedStaff) return;

      renderStaffInscricoesList();

      if (dbAlunosCount) dbAlunosCount.textContent = String(staffAlunos.length);
      if (dbAlunosList) {
        dbAlunosList.innerHTML = "";
        if (staffAlunos.length === 0) {
          dbAlunosList.textContent = "Nenhum aluno cadastrado ainda.";
        } else {
          staffAlunos.forEach((al) => {
            const row = document.createElement("div");
            row.textContent = `${al.nome || "—"} · CPF ${al.cpfMasked || "***.***.***-**"} · ${al.email || "—"} · ${al.whatsapp || "—"} · ${al.unidade || "—"} (${al.curso || "—"})`;
            dbAlunosList.appendChild(row);
          });
        }
      }

      if (dbBolsaoCount) dbBolsaoCount.textContent = String(staffBolsao.length);
      if (dbBolsaoList) {
        dbBolsaoList.innerHTML = "";
        if (staffBolsao.length === 0) {
          dbBolsaoList.textContent = "Nenhuma inscrição histórica do Bolsão encontrada.";
        } else {
          staffBolsao.forEach((b) => {
            const row = document.createElement("div");
            row.textContent = `${b.protocolo || "—"} · ${b.nome || b.email || "Candidato"} · ${b.unidade || "—"} · ${b.curso || "—"} (${b.whatsapp || ""})`;
            dbBolsaoList.appendChild(row);
          });
        }
      }
    }

    function renderStaffComunidadeList() {
      if (!isVerifiedStaff) return;
      if (comuCountEl) comuCountEl.textContent = String(staffComunidadePosts.length);
      if (!comuAdminList) return;
      comuAdminList.innerHTML = "";

      if (staffComunidadePosts.length === 0) {
        const empty = document.createElement("p");
        empty.className = "form-hint";
        empty.textContent = "Nenhuma notícia publicada na Comunidade ainda.";
        comuAdminList.appendChild(empty);
        return;
      }

      staffComunidadePosts.forEach((post) => {
        const row = document.createElement("div");
        row.className = "comunicado-admin-item";

        const info = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = `${post.fixado ? "★ " : ""}${post.titulo || "Notícia"}`;
        const meta = document.createElement("div");
        meta.className = "form-hint";
        const likes = Math.max(0, Number(post.curtidasCount) || 0);
        const fotoTag = post.fotoUrl ? " · com foto" : "";
        meta.textContent = `${post.categoria || "Notícias da Escola"} · ${formatDateBR(post.criadoEm)} · ♥ ${likes} curtida${likes === 1 ? "" : "s"}${fotoTag}`;
        info.appendChild(title);
        info.appendChild(meta);

        const actions = document.createElement("div");
        actions.className = "inscricao-admin-item__actions";

        const viewLink = document.createElement("a");
        viewLink.className = "button button--ghost-navy";
        viewLink.href = `comunidade.html#post-${encodeURIComponent(post.id)}`;
        viewLink.target = "_blank";
        viewLink.rel = "noopener noreferrer";
        viewLink.textContent = "Ver";

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "button button--ghost-navy";
        delBtn.textContent = "Excluir";
        delBtn.addEventListener("click", async () => {
          if (!isVerifiedStaff) return;
          if (!window.confirm(`Deseja excluir a notícia "${post.titulo || ""}" da Comunidade?`)) return;
          delBtn.disabled = true;
          try {
            if (post.fotoPath) {
              try {
                await storage.ref(post.fotoPath).delete();
              } catch {
                // ignora se a foto já tiver sido removida
              }
            }
            await db.collection("comunidade_posts").doc(post.id).delete();
            staffComunidadePosts = staffComunidadePosts.filter((p) => p.id !== post.id);
            renderStaffComunidadeList();
            showAlert(comuFeedback, "Notícia excluída da Comunidade.", "success");
          } catch (err) {
            console.error("Erro ao excluir notícia da Comunidade:", err);
            showAlert(comuFeedback, "Não foi possível excluir a notícia.", "error");
            delBtn.disabled = false;
          }
        });

        actions.appendChild(viewLink);
        actions.appendChild(delBtn);
        row.appendChild(info);
        row.appendChild(actions);
        comuAdminList.appendChild(row);
      });
    }

    if (comuFotoInput && comuFotoPreviewWrap && comuFotoPreviewImg) {
      comuFotoInput.addEventListener("change", () => {
        const file = comuFotoInput.files && comuFotoInput.files[0];
        if (!file) {
          comuFotoPreviewWrap.classList.add("icon-hidden");
          comuFotoPreviewImg.src = "";
          return;
        }
        const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
        if (!allowedTypes.includes(file.type) || file.size > 5 * 1024 * 1024) {
          showAlert(comuFeedback, "Escolha uma imagem JPG, PNG ou WebP com até 5 MB.", "error");
          comuFotoInput.value = "";
          comuFotoPreviewWrap.classList.add("icon-hidden");
          comuFotoPreviewImg.src = "";
          return;
        }
        hideAlert(comuFeedback);
        const reader = new FileReader();
        reader.onload = (ev) => {
          comuFotoPreviewImg.src = String(ev.target?.result || "");
          comuFotoPreviewWrap.classList.remove("icon-hidden");
        };
        reader.readAsDataURL(file);
      });
    }

    if (comuFotoClearBtn && comuFotoInput && comuFotoPreviewWrap && comuFotoPreviewImg) {
      comuFotoClearBtn.addEventListener("click", () => {
        comuFotoInput.value = "";
        comuFotoPreviewImg.src = "";
        comuFotoPreviewWrap.classList.add("icon-hidden");
      });
    }

    if (comuForm) {
      comuForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!isVerifiedStaff) return;
        hideAlert(comuFeedback);

        const titulo = comuTituloInput ? comuTituloInput.value.trim() : "";
        const categoria = comuCategoriaSel ? comuCategoriaSel.value : "Notícias da Escola";
        const resumo = comuResumoInput ? comuResumoInput.value.trim() : "";
        const conteudo = comuConteudoInput ? comuConteudoInput.value.trim() : "";
        const fixado = Boolean(comuFixadoInput && comuFixadoInput.checked);
        const fotoFile = comuFotoInput && comuFotoInput.files ? comuFotoInput.files[0] : null;

        if (titulo.length < 3 || conteudo.length < 5) {
          showAlert(comuFeedback, "Preencha o título e o texto completo da notícia.", "error");
          return;
        }

        if (fotoFile) {
          const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
          if (!allowedTypes.includes(fotoFile.type) || fotoFile.size > 5 * 1024 * 1024) {
            showAlert(comuFeedback, "A foto deve estar em JPG, PNG ou WebP e ter no máximo 5 MB.", "error");
            return;
          }
        }

        if (comuSubmitBtn) comuSubmitBtn.disabled = true;
        try {
          const postId = "post_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
          let fotoUrl = "";
          let fotoPath = "";

          if (fotoFile) {
            const safeName = sanitizeFileName(fotoFile.name || "foto.jpg");
            fotoPath = `comunidade/${postId}/${safeName}`;
            const uploadSnap = await storage.ref(fotoPath).put(fotoFile, {
              contentType: fotoFile.type
            });
            fotoUrl = await uploadSnap.ref.getDownloadURL();
          }

          const nowIso = new Date().toISOString();
          const payload = {
            titulo,
            resumo,
            conteudo,
            categoria,
            fotoUrl,
            fotoPath,
            fixado,
            curtidasCount: 0,
            criadoEm: nowIso,
            autorNome: staffProfile?.nome || "CTA Escola Técnica"
          };

          await db.collection("comunidade_posts").doc(postId).set(payload);
          staffComunidadePosts.unshift({ id: postId, ...payload });
          renderStaffComunidadeList();

          comuForm.reset();
          if (comuFotoPreviewWrap && comuFotoPreviewImg) {
            comuFotoPreviewImg.src = "";
            comuFotoPreviewWrap.classList.add("icon-hidden");
          }
          showAlert(
            comuFeedback,
            "Notícia publicada com sucesso! Ela já está visível para pais e alunos na página Comunidade e na Home.",
            "success"
          );
        } catch (err) {
          console.error("Erro ao publicar notícia da Comunidade:", err);
          showAlert(
            comuFeedback,
            "Não foi possível publicar a notícia agora. Verifique se as regras do Firestore e Storage foram atualizadas.",
            "error"
          );
        } finally {
          if (comuSubmitBtn) comuSubmitBtn.disabled = false;
        }
      });
    }

    async function loadAllStaffData() {
      if (!isVerifiedStaff) return;
      try {
        const [reqSnap, inscSnap, alunosSnap, bolsaoSnap, comSnap, comuSnap] = await Promise.all([
          db.collection("requerimentos").get(),
          db.collection("inscricoes").get(),
          db.collection("usuarios_alunos").get(),
          db.collection("inscricoes_bolsao").get(),
          db.collection("comunicados").orderBy("criadoEm", "desc").limit(100).get(),
          db.collection("comunidade_posts").orderBy("criadoEm", "desc").limit(100).get()
        ]);

        staffReqs = reqSnap.docs
          .map((d) => ({ protocolo: d.id, ...d.data() }))
          .sort((a, b) => String(b.criadoEm || "").localeCompare(String(a.criadoEm || "")));

        staffInscricoes = inscSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => String(b.criadoEm || "").localeCompare(String(a.criadoEm || "")));

        staffAlunos = alunosSnap.docs
          .map((d) => ({ uid: d.id, ...d.data() }))
          .sort((a, b) => String(b.cadastradoEm || "").localeCompare(String(a.cadastradoEm || "")));

        staffBolsao = bolsaoSnap.docs
          .map((d) => ({ protocolo: d.id, ...d.data() }))
          .sort((a, b) => String(b.enviadoEm || b.createdAt || "").localeCompare(String(a.enviadoEm || a.createdAt || "")));

        staffComunicados = comSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
        staffComunidadePosts = comuSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

        renderStaffReqsList();
        renderStaffComunicadosAndNewsletter();
        renderStaffComunidadeList();
        renderStaffDatabaseTables();
      } catch (err) {
        console.error("Erro ao carregar dados do painel:", err);
        showAlert(statusFeedback, "Erro ao carregar registros do banco de dados.", "error");
      }
    }

    // Atualizar Status do Protocolo no Firestore
    if (statusForm) {
      statusForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!isVerifiedStaff || !selectedProtocol) return;
        hideAlert(statusFeedback);

        const novoSt = novoStatusSel ? novoStatusSel.value : "Recebido";
        const novaObs = statusObsInput ? statusObsInput.value.trim() : "";
        const nowIso = new Date().toISOString();

        if (salvarStatusBtn) salvarStatusBtn.disabled = true;
        try {
          await db.collection("requerimentos").doc(selectedProtocol).update({
            status: novoSt,
            observacaoSecretaria: novaObs,
            atualizadoEm: nowIso,
            atualizadoPor: staffUser ? staffUser.email : ""
          });

          const idx = staffReqs.findIndex((r) => r.protocolo === selectedProtocol);
          if (idx !== -1) {
            staffReqs[idx].status = novoSt;
            staffReqs[idx].observacaoSecretaria = novaObs;
            staffReqs[idx].atualizadoEm = nowIso;
            renderStaffReqsList();
            renderStaffReqDetail(staffReqs[idx]);
          }
          showAlert(statusFeedback, `Status do protocolo ${selectedProtocol} salvo no banco como "${novoSt}".`, "success");
        } catch (_err) {
          showAlert(statusFeedback, "Não foi possível salvar a atualização de status. Tente novamente.", "error");
        } finally {
          if (salvarStatusBtn) salvarStatusBtn.disabled = false;
        }
      });
    }

    // Publicar Novo Comunicado Diário
    if (comForm) {
      comForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        if (!isVerifiedStaff) return;
        hideAlert(comFeedback);

        const titulo = comTitulo ? comTitulo.value.trim() : "";
        const publico = comPublico ? comPublico.value : "Todos";
        const categoria = comCategoria ? comCategoria.value : "Comunicado Diário";
        const resumo = comResumo ? comResumo.value.trim() : "";
        const conteudo = comConteudo ? comConteudo.value.trim() : "";
        const fixado = Boolean(comFixado && comFixado.checked);

        if (titulo.length < 3 || conteudo.length < 5) {
          showAlert(comFeedback, "Preencha o título (mín. 3 caracteres) e o texto do comunicado.", "error");
          return;
        }

        if (comPublishBtn) comPublishBtn.disabled = true;
        try {
          const nowIso = new Date().toISOString();
          const docData = {
            titulo,
            resumo,
            conteudo,
            publico,
            categoria,
            fixado,
            criadoEm: nowIso,
            atualizadoEm: nowIso,
            autorEmail: staffUser ? staffUser.email : "",
            autorNome: staffProfile?.nome || staffUser?.email || "Coordenação CTA"
          };
          const docRef = await db.collection("comunicados").add(docData);
          staffComunicados.unshift({ id: docRef.id, ...docData });
          comForm.reset();
          renderStaffComunicadosAndNewsletter();
          showAlert(comFeedback, "Comunicado publicado com sucesso na Área do Aluno!", "success");
        } catch (_err) {
          showAlert(comFeedback, "Não foi possível publicar o comunicado. Verifique suas permissões.", "error");
        } finally {
          if (comPublishBtn) comPublishBtn.disabled = false;
        }
      });
    }

    // Copiar e-mails / Exportar inscritos da Newsletter (exige staff autenticado)
    if (copyNewsletterBtn) {
      copyNewsletterBtn.addEventListener("click", async () => {
        if (!isVerifiedStaff) return;
        const emails = staffAlunos
          .filter((a) => a.newsletterOptIn !== false && a.email)
          .map((a) => a.email)
          .join(", ");
        if (!emails) {
          showAlert(comFeedback, "Não há e-mails inscritos na newsletter ainda.", "warning");
          return;
        }
        try {
          await navigator.clipboard.writeText(emails);
          showAlert(comFeedback, "Lista de e-mails copiada para a área de transferência!", "success");
        } catch (_err) {
          showAlert(comFeedback, "Não foi possível copiar automaticamente. Use o botão Exportar inscritos (.CSV).", "warning");
        }
      });
    }

    if (exportNewsletterBtn) {
      exportNewsletterBtn.addEventListener("click", () => {
        if (!isVerifiedStaff) return;
        const subscribers = staffAlunos.filter((a) => a.newsletterOptIn !== false && a.email);
        const header = ["Nome", "Email", "WhatsApp", "Unidade", "Curso", "Cadastrado_Em"];
        const rows = subscribers.map((a) =>
          [a.nome, a.email, a.whatsapp, a.unidade, a.curso, a.cadastradoEm]
            .map((v) => `"${String(v || "").replace(/"/g, '""')}"`)
            .join(";")
        );
        downloadFile(
          `cta_newsletter_inscritos_${new Date().toISOString().slice(0, 10)}.csv`,
          `\uFEFF${header.join(";")}\n${rows.join("\n")}`,
          "text/csv;charset=utf-8;"
        );
      });
    }

    if (exportInscricoesBtn) {
      exportInscricoesBtn.addEventListener("click", () => {
        if (!isVerifiedStaff) return;
        const header = [
          "Data_Hora",
          "Nome",
          "Email",
          "Telefone",
          "Unidade",
          "Curso",
          "Segmento",
          "Como_Conheceu",
          "Status",
          "Aluno_CPF",
          "Aluno_Nascimento",
          "Aluno_WhatsApp",
          "Resp_Financeiro_Nome",
          "Resp_CPF",
          "Resp_Nascimento",
          "Resp_WhatsApp",
          "Resp_Email",
          "Resp_CEP",
          "Resp_Endereco"
        ];
        const rows = staffInscricoes.map((i) =>
          [
            i.criadoEm,
            i.nome,
            i.email,
            i.telefone,
            i.unidade,
            i.curso,
            i.segmento,
            i.comoConheceu,
            i.status,
            i.alunoCpf,
            i.alunoNascimento,
            i.alunoWhatsapp,
            i.responsavelNome,
            i.responsavelCpf,
            i.responsavelNascimento,
            i.responsavelWhatsapp,
            i.responsavelEmail,
            i.responsavelCep,
            i.responsavelEndereco
          ]
            .map((v) => `"${String(v || "").replace(/"/g, '""')}"`)
            .join(";")
        );
        downloadFile(
          `cta_inscricoes_site_${new Date().toISOString().slice(0, 10)}.csv`,
          `\uFEFF${header.join(";")}\n${rows.join("\n")}`,
          "text/csv;charset=utf-8;"
        );
      });
    }

    // Exportações gerais do painel (estritamente bloqueadas sem autenticação)
    if (exportCsvBtn) {
      exportCsvBtn.addEventListener("click", () => {
        if (!isVerifiedStaff) return;
        const header = [
          "Protocolo",
          "Status",
          "Aluno",
          "CPF_Mascarado",
          "Email",
          "WhatsApp",
          "Unidade",
          "Curso",
          "Ano_Conclusao",
          "Tipo_Requerimento",
          "Criado_Em"
        ];
        const rows = staffReqs.map((r) =>
          [
            r.protocolo,
            r.status,
            r.nome,
            r.cpfMasked,
            r.email,
            r.whatsapp,
            r.unidade,
            r.curso,
            r.anoConclusao,
            r.tipoRequerimento,
            r.criadoEm
          ]
            .map((v) => `"${String(v || "").replace(/"/g, '""')}"`)
            .join(";")
        );
        downloadFile(
          `cta_secretaria_requerimentos_${new Date().toISOString().slice(0, 10)}.csv`,
          `\uFEFF${header.join(";")}\n${rows.join("\n")}`,
          "text/csv;charset=utf-8;"
        );
      });
    }

    if (exportJsonBtn) {
      exportJsonBtn.addEventListener("click", () => {
        if (!isVerifiedStaff) return;
        const payload = {
          exportadoEm: new Date().toISOString(),
          inscricoesSite: staffInscricoes,
          requerimentosSecretaria: staffReqs,
          alunosCadastrados: staffAlunos.map((a) => ({
            nome: a.nome,
            email: a.email,
            whatsapp: a.whatsapp,
            cpfMasked: a.cpfMasked,
            unidade: a.unidade,
            curso: a.curso,
            newsletterOptIn: a.newsletterOptIn !== false
          })),
          comunicadosPublicados: staffComunicados,
          noticiasComunidade: staffComunidadePosts,
          inscricoesBolsaoHistorico: staffBolsao
        };
        downloadFile(
          `cta_banco_dados_${new Date().toISOString().slice(0, 10)}.json`,
          JSON.stringify(payload, null, 2),
          "application/json;charset=utf-8;"
        );
      });
    }

    if (refreshBtn) {
      refreshBtn.addEventListener("click", async () => {
        if (!isVerifiedStaff) return;
        refreshBtn.disabled = true;
        await loadAllStaffData();
        refreshBtn.disabled = false;
      });
    }

    if (logoutBtn) {
      logoutBtn.addEventListener("click", async () => {
        clearStaffMemoryAndUI();
        await auth.signOut();
      });
    }

    [filtroProtocolo, filtroStatus, filtroUnidade].forEach((el) => {
      if (!el) return;
      el.addEventListener("input", renderStaffReqsList);
      el.addEventListener("change", renderStaffReqsList);
    });

    // Estado inicial: tudo oculto até validação no servidor
    clearStaffMemoryAndUI();

    auth.onAuthStateChanged(async (user) => {
      if (!user || user.isAnonymous) {
        clearStaffMemoryAndUI();
        return;
      }
      try {
        const staffDoc = await db.collection("equipe_secretaria").doc(user.uid).get();
        if (!staffDoc.exists || staffDoc.data().ativo !== true) {
          clearStaffMemoryAndUI();
          await auth.signOut();
          return;
        }

        isVerifiedStaff = true;
        staffUser = user;
        staffProfile = staffDoc.data();

        if (userEmailEl) {
          userEmailEl.textContent = staffProfile.nome
            ? `${staffProfile.nome} (${user.email})`
            : user.email;
        }
        if (loginCard) {
          loginCard.classList.add("icon-hidden");
          loginCard.hidden = true;
          loginCard.style.setProperty("display", "none", "important");
        }
        if (dashboard) {
          dashboard.classList.remove("icon-hidden");
          dashboard.hidden = false;
          dashboard.style.setProperty("display", "flex", "important");
        }
        hideAlert(loginAlert);
        resetStaffInactivityTimer();
        await loadAllStaffData();
      } catch (_err) {
        clearStaffMemoryAndUI();
      }
    });
  }
});
