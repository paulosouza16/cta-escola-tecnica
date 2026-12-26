
function getLocalDuplicateRegistry() {
  try {
    return JSON.parse(localStorage.getItem("cta_bolsao_inscricoes_v1") || "{}");
  } catch {
    return {};
  }
}
window.getLocalDuplicateRegistry = getLocalDuplicateRegistry;
document.addEventListener("DOMContentLoaded", () => {
  const menuToggle = document.getElementById("menu-toggle");
  const mobileNav = document.getElementById("mobile-navigation");
  const iconMenu = document.getElementById("icon-menu");
  const iconClose = document.getElementById("icon-close");
  const yearEl = document.getElementById("current-year");

  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }

  if (menuToggle && mobileNav) {
    function setMenuOpen(open) {
      mobileNav.classList.toggle("main-nav--open", open);
      menuToggle.setAttribute("aria-expanded", String(open));
      menuToggle.setAttribute("aria-label", open ? "Fechar menu" : "Abrir menu");
      if (iconMenu && iconClose) {
        iconMenu.classList.toggle("icon-hidden", open);
        iconClose.classList.toggle("icon-hidden", !open);
      }
    }

    menuToggle.addEventListener("click", () => {
      const isOpen = mobileNav.classList.contains("main-nav--open");
      setMenuOpen(!isOpen);
    });

    mobileNav.querySelectorAll("a[href^='#']").forEach((link) => {
      link.addEventListener("click", () => setMenuOpen(false));
    });
  }

  // Dropdown de Login no cabeçalho (suporte a clique/toque no mobile e tecla Escape)
  const loginDropdowns = Array.from(document.querySelectorAll(".nav-dropdown"));
  if (loginDropdowns.length > 0) {
    function closeAllLoginDropdowns() {
      loginDropdowns.forEach((dd) => {
        dd.classList.remove("nav-dropdown--open");
        const trigger = dd.querySelector(".header-login-btn");
        if (trigger) trigger.setAttribute("aria-expanded", "false");
      });
    }

    loginDropdowns.forEach((dd) => {
      const trigger = dd.querySelector(".header-login-btn");
      if (!trigger) return;
      trigger.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        const willOpen = !dd.classList.contains("nav-dropdown--open");
        closeAllLoginDropdowns();
        if (willOpen) {
          dd.classList.add("nav-dropdown--open");
          trigger.setAttribute("aria-expanded", "true");
        }
      });
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".nav-dropdown")) {
        closeAllLoginDropdowns();
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeAllLoginDropdowns();
      }
    });
  }

  // Hero Slider
  const slider = document.getElementById("hero-slider");
  if (slider) {
    const slides = Array.from(slider.querySelectorAll(".hero-slide"));
    const dots = Array.from(slider.querySelectorAll(".hero-slider-dot"));
    const prevBtn = document.getElementById("hero-prev");
    const nextBtn = document.getElementById("hero-next");
    let currentIndex = 0;
    let timer = null;

    function goToSlide(index) {
      currentIndex = (index + slides.length) % slides.length;
      slides.forEach((slide, idx) => {
        slide.classList.toggle("hero-slide--active", idx === currentIndex);
      });
      dots.forEach((dot, idx) => {
        const isActive = idx === currentIndex;
        dot.classList.toggle("hero-slider-dot--active", isActive);
      });
    }

    function startAutoPlay() {
      stopAutoPlay();
      timer = window.setInterval(() => {
        goToSlide(currentIndex + 1);
      }, 4500);
    }

    function stopAutoPlay() {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
    }

    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        goToSlide(currentIndex - 1);
        startAutoPlay();
      });
    }

    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        goToSlide(currentIndex + 1);
        startAutoPlay();
      });
    }

    dots.forEach((dot, idx) => {
      dot.addEventListener("click", () => {
        goToSlide(idx);
        startAutoPlay();
      });
    });

    slider.addEventListener("mouseenter", stopAutoPlay);
    slider.addEventListener("mouseleave", startAutoPlay);

    startAutoPlay();
  }

  // Enrollment Form (inscricao.html)
  const enrollForm = document.getElementById("enroll-form");
  const enrollSuccess = document.getElementById("enroll-success");
  const enrollSummary = document.getElementById("enroll-summary");
  const whatsappLink = document.getElementById("enroll-whatsapp-link");
  const mailtoLink = document.getElementById("enroll-mailto-link");
  const resetBtn = document.getElementById("enroll-reset-btn");
  const phoneInput = document.getElementById("telefone");
  const cursoSelect = document.getElementById("curso");

  if (cursoSelect) {
    const params = new URLSearchParams(window.location.search);
    const cursoParam = params.get("curso");
    if (cursoParam) {
      cursoSelect.value = cursoParam;
    }
  }

  function formatPhoneMask(raw) {
    const digits = String(raw || "").replace(/\D/g, "").slice(0, 11);
    if (digits.length > 6) {
      return `(${digits.slice(0, 2)}) ${digits.slice(2, digits.length - 4)}-${digits.slice(-4)}`;
    }
    if (digits.length > 2) {
      return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
    }
    if (digits.length > 0) {
      return `(${digits}`;
    }
    return "";
  }

  function formatCpfMask(raw) {
    const d = String(raw || "").replace(/\D/g, "").slice(0, 11);
    if (d.length > 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
    if (d.length > 6) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
    if (d.length > 3) return `${d.slice(0, 3)}.${d.slice(3)}`;
    return d;
  }

  function formatCepMask(raw) {
    const d = String(raw || "").replace(/\D/g, "").slice(0, 8);
    if (d.length > 5) return `${d.slice(0, 5)}-${d.slice(5)}`;
    return d;
  }

  function isValidEnrollCpf(raw) {
    const cpf = String(raw || "").replace(/\D/g, "");
    if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
    let sum = 0;
    for (let i = 0; i < 9; i++) sum += Number(cpf[i]) * (10 - i);
    let rev = 11 - (sum % 11);
    if (rev === 10 || rev === 11) rev = 0;
    if (rev !== Number(cpf[9])) return false;
    sum = 0;
    for (let i = 0; i < 10; i++) sum += Number(cpf[i]) * (11 - i);
    rev = 11 - (sum % 11);
    if (rev === 10 || rev === 11) rev = 0;
    return rev === Number(cpf[10]);
  }

  function maskCpfDisplay(raw) {
    const d = String(raw || "").replace(/\D/g, "");
    if (d.length !== 11) return "***.***.***-**";
    return `***.***.***-${d.slice(-2)}`;
  }

  function calcEnrollAge(dateStr) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ""))) return null;
    const [y, m, d] = dateStr.split("-").map(Number);
    const birth = new Date(y, m - 1, d);
    if (
      Number.isNaN(birth.getTime()) ||
      birth.getFullYear() !== y ||
      birth.getMonth() !== m - 1 ||
      birth.getDate() !== d
    ) {
      return null;
    }
    const today = new Date();
    let age = today.getFullYear() - y;
    const monthDiff = today.getMonth() - (m - 1);
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < d)) age--;
    return age;
  }

  if (phoneInput) {
    phoneInput.addEventListener("input", (e) => {
      e.target.value = formatPhoneMask(e.target.value);
    });
  }

  ["respWhatsapp", "alunoWhatsapp"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener("input", (e) => {
        e.target.value = formatPhoneMask(e.target.value);
      });
    }
  });

  ["respCpf", "alunoCpf"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.addEventListener("input", (e) => {
        e.target.value = formatCpfMask(e.target.value);
      });
    }
  });

  const respCepInput = document.getElementById("respCep");
  const respEnderecoInput = document.getElementById("respEndereco");
  const hintRespCep = document.getElementById("hint-respCep");
  let lastQueriedCep = "";

  if (respCepInput) {
    respCepInput.addEventListener("input", async (e) => {
      e.target.value = formatCepMask(e.target.value);
      const digits = e.target.value.replace(/\D/g, "");
      if (digits.length === 8 && digits !== lastQueriedCep) {
        lastQueriedCep = digits;
        try {
          const resp = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
          if (!resp.ok) return;
          const data = await resp.json();
          if (data && !data.erro && respEnderecoInput) {
            const sugestao = [
              data.logradouro,
              data.bairro ? `– ${data.bairro}` : "",
              data.localidade && data.uf ? `${data.localidade}/${data.uf}` : data.localidade || ""
            ]
              .filter(Boolean)
              .join(", ")
              .replace(", –", " –");
            if (sugestao && !respEnderecoInput.value.trim()) {
              respEnderecoInput.value = sugestao;
              if (hintRespCep) {
                hintRespCep.textContent = "Endereço sugerido pelo CEP — complete com o número e complemento.";
              }
            }
          }
        } catch {
          // fallback silencioso se ViaCEP estiver indisponível
        }
      }
    });
  }

  const unidadeSelectEnroll = document.getElementById("unidade");
  const ALLOWED_ENROLL_COURSES = {
    Bangu: ["Eletrotécnica", "Enfermagem", "Informática"],
  };

  function syncEnrollCourses(selectedUnit, keepCourse) {
    if (!cursoSelect) return;
    const unitKey = selectedUnit || "Bangu";
    const allowed = ALLOWED_ENROLL_COURSES[unitKey] || ["Eletrotécnica", "Enfermagem", "Informática"];

    const current = keepCourse !== undefined ? keepCourse : cursoSelect.value;
    cursoSelect.innerHTML = '<option value="">Selecione o curso</option>';
    allowed.forEach((c) => {
      const opt = document.createElement("option");
      opt.value = c;
      opt.textContent = c === "Eletrotécnica" ? "Técnico em Eletrotécnica" : c === "Enfermagem" ? "Técnico em Enfermagem" : "Técnico em Informática";
      cursoSelect.appendChild(opt);
    });

    if (current && allowed.includes(current)) {
      cursoSelect.value = current;
    } else {
      cursoSelect.value = "";
    }
  }

  if (unidadeSelectEnroll) {
    unidadeSelectEnroll.value = "Bangu";
    unidadeSelectEnroll.addEventListener("change", () => {
      unidadeSelectEnroll.value = "Bangu";
      syncEnrollCourses("Bangu");
    });
  }

  if (cursoSelect) {
    const params = new URLSearchParams(window.location.search);
    const cursoParam = params.get("curso");
    syncEnrollCourses("Bangu", cursoParam || undefined);
  }

  const segmentoSelectEnroll = document.getElementById("segmento");
  const defaultFieldsWrap = document.getElementById("enroll-default-fields");
  const medioTecnicoFieldsWrap = document.getElementById("enroll-medio-tecnico-fields");
  const cursoReqStar = document.getElementById("curso-req-star");
  const hintCursoEl = document.getElementById("hint-curso");
  const NON_TECHNICAL_SEGMENTS = ["Ensino Médio Geral & EJA", "Qualificação Profissional"];
  const MEDIO_TECNICO_SEGMENT = "Ensino Médio Técnico";
  const DEFAULT_FIELD_IDS = ["nome", "email", "telefone"];
  const MEDIO_TECNICO_FIELD_IDS = [
    "respNome",
    "respCpf",
    "respNascimento",
    "respWhatsapp",
    "respEmail",
    "respCep",
    "respEndereco",
    "alunoNome",
    "alunoCpf",
    "alunoNascimento",
    "alunoWhatsapp"
  ];

  function isTechnicalSegment(segValue) {
    return !NON_TECHNICAL_SEGMENTS.includes(String(segValue || "").trim());
  }

  function clearFieldErrors(ids) {
    ids.forEach((id) => {
      const el = document.getElementById(id);
      const errEl = document.getElementById(`error-${id}`);
      el?.classList.remove("form-input--error", "form-select--error");
      errEl?.classList.add("icon-hidden");
    });
  }

  function setFieldError(id, hasError) {
    const el = document.getElementById(id);
    const errEl = document.getElementById(`error-${id}`);
    if (el) {
      el.classList.toggle(el.tagName === "SELECT" ? "form-select--error" : "form-input--error", hasError);
    }
    if (errEl) {
      errEl.classList.toggle("icon-hidden", !hasError);
    }
  }

  function syncEnrollSegmentUI() {
    const seg = segmentoSelectEnroll ? segmentoSelectEnroll.value : "";
    const isMedioTec = seg === MEDIO_TECNICO_SEGMENT;

    if (defaultFieldsWrap) {
      defaultFieldsWrap.classList.toggle("icon-hidden", isMedioTec);
      defaultFieldsWrap.hidden = isMedioTec;
    }
    if (medioTecnicoFieldsWrap) {
      medioTecnicoFieldsWrap.classList.toggle("icon-hidden", !isMedioTec);
      medioTecnicoFieldsWrap.hidden = !isMedioTec;
    }

    DEFAULT_FIELD_IDS.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.required = !isMedioTec;
    });
    MEDIO_TECNICO_FIELD_IDS.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.required = isMedioTec;
    });

    if (isMedioTec) {
      clearFieldErrors(DEFAULT_FIELD_IDS);
    } else {
      clearFieldErrors(MEDIO_TECNICO_FIELD_IDS);
    }

    if (cursoSelect) {
      const required = isTechnicalSegment(seg);
      cursoSelect.required = required;
      if (cursoReqStar) {
        cursoReqStar.classList.toggle("icon-hidden", !required);
      }
      if (hintCursoEl) {
        hintCursoEl.textContent = required
          ? "Obrigatório para os cursos técnicos."
          : "Opcional para este segmento — você pode deixar em branco.";
      }
      if (!required) {
        clearFieldErrors(["curso"]);
      }
    }
  }

  if (segmentoSelectEnroll) {
    segmentoSelectEnroll.addEventListener("change", syncEnrollSegmentUI);
    syncEnrollSegmentUI();
  }

  if (enrollForm) {
    enrollForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const segmento = segmentoSelectEnroll ? segmentoSelectEnroll.value : "";
      const isMedioTec = segmento === MEDIO_TECNICO_SEGMENT;
      const unidadeEl = document.getElementById("unidade");
      const cursoEl = document.getElementById("curso");
      const comoConheceuEl = document.getElementById("comoConheceu");
      const lgpdEl = document.getElementById("enroll-lgpd");

      const unidade = unidadeEl ? unidadeEl.value : "";
      const curso = cursoEl ? cursoEl.value : "";
      const comoConheceu = comoConheceuEl ? comoConheceuEl.value : "";
      const cursoObrigatorio = isTechnicalSegment(segmento);

      let valid = true;

      if (!segmento) {
        valid = false;
        setFieldError("segmento", true);
      } else {
        setFieldError("segmento", false);
      }

      let nome = "";
      let email = "";
      let telefone = "";
      let medioTecnicoData = null;

      if (isMedioTec) {
        const respNome = (document.getElementById("respNome")?.value || "").trim();
        const respCpf = (document.getElementById("respCpf")?.value || "").trim();
        const respCpfDigits = respCpf.replace(/\D/g, "");
        const respNascimento = (document.getElementById("respNascimento")?.value || "").trim();
        const respAge = calcEnrollAge(respNascimento);
        const respWhatsapp = (document.getElementById("respWhatsapp")?.value || "").trim();
        const respWhatsappDigits = respWhatsapp.replace(/\D/g, "");
        const respEmail = (document.getElementById("respEmail")?.value || "").trim();
        const respCep = (document.getElementById("respCep")?.value || "").trim();
        const respCepDigits = respCep.replace(/\D/g, "");
        const respEndereco = (document.getElementById("respEndereco")?.value || "").trim();

        const alunoNome = (document.getElementById("alunoNome")?.value || "").trim();
        const alunoCpf = (document.getElementById("alunoCpf")?.value || "").trim();
        const alunoCpfDigits = alunoCpf.replace(/\D/g, "");
        const alunoNascimento = (document.getElementById("alunoNascimento")?.value || "").trim();
        const alunoAge = calcEnrollAge(alunoNascimento);
        const alunoWhatsapp = (document.getElementById("alunoWhatsapp")?.value || "").trim();
        const alunoWhatsappDigits = alunoWhatsapp.replace(/\D/g, "");

        const checks = [
          ["respNome", respNome.length >= 5 && respNome.includes(" ")],
          ["respCpf", isValidEnrollCpf(respCpf)],
          ["respNascimento", respAge !== null && respAge >= 18 && respAge <= 110],
          ["respWhatsapp", respWhatsappDigits.length >= 10 && respWhatsappDigits.length <= 11],
          ["respEmail", /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(respEmail)],
          ["respCep", respCepDigits.length === 8],
          ["respEndereco", respEndereco.length >= 8],
          ["alunoNome", alunoNome.length >= 5 && alunoNome.includes(" ")],
          ["alunoCpf", isValidEnrollCpf(alunoCpf) && alunoCpfDigits !== respCpfDigits],
          ["alunoNascimento", alunoAge !== null && alunoAge >= 10 && alunoAge <= 95],
          ["alunoWhatsapp", alunoWhatsappDigits.length >= 10 && alunoWhatsappDigits.length <= 11]
        ];

        checks.forEach(([id, ok]) => {
          setFieldError(id, !ok);
          if (!ok) valid = false;
        });

        nome = alunoNome;
        email = respEmail.toLowerCase();
        telefone = alunoWhatsapp;
        medioTecnicoData = {
          alunoCpf: formatCpfMask(alunoCpf),
          alunoNascimento,
          alunoWhatsapp: formatPhoneMask(alunoWhatsapp),
          responsavelNome: respNome,
          responsavelCpf: formatCpfMask(respCpf),
          responsavelNascimento: respNascimento,
          responsavelWhatsapp: formatPhoneMask(respWhatsapp),
          responsavelEmail: respEmail.toLowerCase(),
          responsavelCep: formatCepMask(respCep),
          responsavelEndereco: respEndereco
        };
      } else {
        nome = (document.getElementById("nome")?.value || "").trim();
        email = (document.getElementById("email")?.value || "").trim();
        telefone = (document.getElementById("telefone")?.value || "").trim();
        const telefoneDigits = telefone.replace(/\D/g, "");

        const nomeOk = nome.length >= 3;
        const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
        const telOk = telefoneDigits.length >= 10 && telefoneDigits.length <= 11;

        setFieldError("nome", !nomeOk);
        setFieldError("email", !emailOk);
        setFieldError("telefone", !telOk);
        if (!nomeOk || !emailOk || !telOk) valid = false;
      }

      if (!unidade || !ALLOWED_ENROLL_COURSES[unidade]) {
        valid = false;
        setFieldError("unidade", true);
      } else {
        setFieldError("unidade", false);
      }

      const allowedCoursesForUnit = ALLOWED_ENROLL_COURSES[unidade] || [];
      const cursoValido = cursoObrigatorio
        ? Boolean(curso && allowedCoursesForUnit.includes(curso))
        : !curso || allowedCoursesForUnit.includes(curso);
      if (!cursoValido) {
        valid = false;
        setFieldError("curso", true);
      } else {
        setFieldError("curso", false);
      }

      const lgpdOk = Boolean(lgpdEl && lgpdEl.checked);
      setFieldError("enroll-lgpd", !lgpdOk);
      if (!lgpdOk) valid = false;

      const enrollErrorEl = document.getElementById("enroll-error");
      if (enrollErrorEl) {
        enrollErrorEl.textContent = "";
        enrollErrorEl.classList.add("icon-hidden");
      }

      if (!valid) {
        const firstErr = enrollForm.querySelector(".form-input--error, .form-select--error, #error-enroll-lgpd:not(.icon-hidden)");
        firstErr?.scrollIntoView({ behavior: "smooth", block: "center" });
        return;
      }

      const submitBtnEnroll = enrollForm.querySelector("button[type='submit']");
      if (submitBtnEnroll) submitBtnEnroll.disabled = true;

      let savedToDatabase = false;
      try {
        const firestoreConfig = window.CTA_SECRETARIA_CONFIG?.firebaseClientConfig;
        if (!firestoreConfig?.projectId || !firestoreConfig?.apiKey) {
          throw new Error("Configuração de banco indisponível.");
        }

        const docId = "insc_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7);
        const nowIso = new Date().toISOString();
        const inscPayload = {
          nome,
          email: email.toLowerCase(),
          telefone: telefone || "",
          unidade: "Bangu",
          curso,
          segmento: segmento || "",
          comoConheceu: comoConheceu || "",
          criadoEm: nowIso,
          status: "Pendente de Contato",
          consentimentoLgpd: true,
          ...(medioTecnicoData || {})
        };

        if (typeof window.firebase !== "undefined" && window.firebase.firestore) {
          if (!window.firebase.apps.length) {
            window.firebase.initializeApp(firestoreConfig);
          }
          await window.firebase.firestore().collection("inscricoes").doc(docId).set(inscPayload);
          savedToDatabase = true;
        } else {
          const restFields = {};
          Object.entries(inscPayload).forEach(([k, v]) => {
            if (typeof v === "boolean") {
              restFields[k] = { booleanValue: v };
            } else {
              restFields[k] = { stringValue: String(v ?? "") };
            }
          });
          const firestoreUrl =
            "https://firestore.googleapis.com/v1/projects/" +
            firestoreConfig.projectId +
            "/databases/(default)/documents/inscricoes?documentId=" +
            encodeURIComponent(docId) +
            "&key=" +
            encodeURIComponent(firestoreConfig.apiKey);
          const resp = await fetch(firestoreUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ fields: restFields })
          });
          if (!resp.ok) {
            throw new Error(`HTTP ${resp.status}`);
          }
          savedToDatabase = true;
        }
      } catch (fErr) {
        console.error("Erro ao gravar inscrição:", fErr);
      } finally {
        if (submitBtnEnroll) submitBtnEnroll.disabled = false;
      }

      if (!savedToDatabase) {
        if (enrollErrorEl) {
          enrollErrorEl.textContent =
            "Não foi possível registrar sua inscrição no momento. Verifique sua conexão e tente novamente ou fale diretamente pelo WhatsApp (21) 99436-8367.";
          enrollErrorEl.classList.remove("icon-hidden");
          enrollErrorEl.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        return;
      }

      const summaryItems = isMedioTec && medioTecnicoData
        ? [
            ["Segmento", segmento],
            ["Unidade", "CTA – Unidade Bangu"],
            curso ? ["Curso de interesse", curso] : null,
            ["Responsável Financeiro", medioTecnicoData.responsavelNome],
            ["CPF do responsável", maskCpfDisplay(medioTecnicoData.responsavelCpf)],
            ["WhatsApp do responsável", medioTecnicoData.responsavelWhatsapp],
            ["E-mail do responsável", medioTecnicoData.responsavelEmail],
            ["CEP", medioTecnicoData.responsavelCep],
            ["Endereço", medioTecnicoData.responsavelEndereco],
            ["Aluno", nome],
            ["CPF do aluno", maskCpfDisplay(medioTecnicoData.alunoCpf)],
            ["WhatsApp do aluno", medioTecnicoData.alunoWhatsapp],
            comoConheceu ? ["Como nos conheceu", comoConheceu] : null
          ].filter(Boolean)
        : [
            ["Segmento", segmento],
            ["Nome", nome],
            ["E-mail", email],
            ["WhatsApp", telefone],
            ["Unidade", "CTA – Unidade Bangu"],
            curso ? ["Curso de interesse", curso] : null,
            comoConheceu ? ["Como nos conheceu", comoConheceu] : null
          ].filter(Boolean);

      if (enrollSummary) {
        enrollSummary.innerHTML = "";
        summaryItems.forEach(([label, val]) => {
          const row = document.createElement("div");
          const strong = document.createElement("strong");
          strong.textContent = `${label}: `;
          row.appendChild(strong);
          row.appendChild(document.createTextNode(val));
          enrollSummary.appendChild(row);
        });
      }

      const msgLines = [
        "Olá, CTA! Sua jornada de formação técnica começa aqui — enviei meus dados:",
        ...summaryItems.map(([label, val]) => `• ${label}: ${val}`)
      ];

      const textEncoded = encodeURIComponent(msgLines.join("\n"));
      if (whatsappLink) {
        whatsappLink.setAttribute("href", `https://wa.me/5521994368367?text=${textEncoded}`);
      }
      if (mailtoLink) {
        const assuntoCurso = curso || segmento || "Pré-inscrição";
        const subjectEncoded = encodeURIComponent(`Nova Inscrição CTA — ${nome} (${assuntoCurso})`);
        mailtoLink.setAttribute(
          "href",
          `mailto:faleconosco@ctarj.org.br?subject=${subjectEncoded}&body=${textEncoded}`
        );
      }

      enrollForm.classList.add("icon-hidden");
      enrollSuccess?.classList.remove("icon-hidden");
      enrollSuccess?.scrollIntoView({ behavior: "smooth", block: "center" });
    });

    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        enrollForm.reset();
        lastQueriedCep = "";
        if (hintRespCep) {
          hintRespCep.textContent = "Informe o CEP com 8 dígitos.";
        }
        if (unidadeSelectEnroll) unidadeSelectEnroll.value = "Bangu";
        syncEnrollCourses("Bangu", "");
        clearFieldErrors(["segmento", "unidade", "curso", "enroll-lgpd", ...DEFAULT_FIELD_IDS, ...MEDIO_TECNICO_FIELD_IDS]);
        syncEnrollSegmentUI();
        enrollSuccess?.classList.add("icon-hidden");
        enrollForm.classList.remove("icon-hidden");
      });
    }
  }

  // Community filter tabs
  const communityTabs = Array.from(document.querySelectorAll(".community-tab"));
  const communityGrid = document.getElementById("community-grid");
  if (communityTabs.length > 0 && communityGrid) {
    const cards = Array.from(communityGrid.querySelectorAll("[data-category]"));
    communityTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const filter = tab.getAttribute("data-filter") || "all";
        communityTabs.forEach((t) => {
          const isActive = t === tab;
          t.classList.toggle("community-tab--active", isActive);
        });
        cards.forEach((card) => {
          const cat = card.getAttribute("data-category");
          const show = filter === "all" || cat === filter;
          card.classList.toggle("community-card--hidden", !show);
        });
      });
    });
  }

  // Career trail tabs
  const trailTabs = Array.from(document.querySelectorAll(".trail-tab"));
  const trailPanels = Array.from(document.querySelectorAll(".trail-panel"));
  if (trailTabs.length > 0 && trailPanels.length > 0) {
    trailTabs.forEach((tab) => {
      tab.addEventListener("click", () => {
        const target = tab.getAttribute("data-trail");
        trailTabs.forEach((t) => {
          const isActive = t === tab;
          t.classList.toggle("trail-tab--active", isActive);
        });
        trailPanels.forEach((panel) => {
          const isMatch = panel.getAttribute("data-trail-panel") === target;
          panel.classList.toggle("trail-panel--active", isMatch);
        });
      });
    });
  }

  // Interactive step selection inside career trails
  const stepCards = Array.from(document.querySelectorAll(".trail-step-card"));
  stepCards.forEach((card) => {
    card.addEventListener("click", () => {
      const parentGrid = card.closest(".trail-steps-grid");
      if (!parentGrid) return;
      parentGrid.querySelectorAll(".trail-step-card").forEach((c) => {
        c.classList.toggle("trail-step-card--selected", c === card);
      });
    });
  });

  // Mapa Interativo da Unidade (#unidades)
  const mapIframe = document.getElementById("unit-map-iframe");
  const mapTitle = document.getElementById("map-active-title");
  const mapAddress = document.getElementById("map-active-address");
  const mapRouteBtn = document.getElementById("map-external-route");
  const unitCards = Array.from(document.querySelectorAll("[data-map-unit]"));
  const unitTriggers = Array.from(document.querySelectorAll("[data-select-unit]"));

  const unitMapData = {
    bangu: {
      title: "CTA – Unidade Bangu",
      address: "Campus da Universidade Cândido Mendes · Rua Doze, 409, Loja A – Bangu, Rio de Janeiro/RJ",
      embedUrl:
        "https://maps.google.com/maps?q=Rua+Doze,+409,+Bangu,+Rio+de+Janeiro+-+RJ&t=&z=16&ie=UTF8&iwloc=&output=embed",
      routeUrl:
        "https://www.google.com/maps/dir/?api=1&destination=Rua+Doze%2C+409+-+Bangu%2C+Rio+de+Janeiro+-+RJ",
    },
  };

  function selectMapUnit(unitKey) {
    const info = unitMapData[unitKey];
    if (!info) return;
    if (mapIframe && mapIframe.getAttribute("src") !== info.embedUrl) {
      mapIframe.setAttribute("src", info.embedUrl);
    }
    if (mapTitle) mapTitle.textContent = info.title;
    if (mapAddress) mapAddress.textContent = info.address;
    if (mapRouteBtn) mapRouteBtn.setAttribute("href", info.routeUrl);

    unitCards.forEach((card) => {
      const isMatch = card.getAttribute("data-map-unit") === unitKey;
      card.classList.toggle("location-card--active", isMatch);
    });

    document.querySelectorAll(".map-switch-btn").forEach((btn) => {
      const isMatch = btn.getAttribute("data-select-unit") === unitKey;
      btn.classList.toggle("map-switch-btn--active", isMatch);
    });
  }

  unitTriggers.forEach((btn) => {
    btn.addEventListener("click", () => {
      const unitKey = btn.getAttribute("data-select-unit");
      if (unitKey) selectMapUnit(unitKey);
    });
  });

  unitCards.forEach((card) => {
    card.addEventListener("click", (e) => {
      if (e.target.closest("a")) return;
      const unitKey = card.getAttribute("data-map-unit");
      if (unitKey) selectMapUnit(unitKey);
    });
  });
});


// ============================================================================
// Fase A — Bolsão do CTA (bolsao.html)
// ============================================================================
document.addEventListener("DOMContentLoaded", () => {
  const bolsaoForm = document.getElementById("bolsao-form");
  if (!bolsaoForm) return;

  const ALLOWED_COURSES_BY_UNIT = {
    Bangu: ["Eletrotécnica", "Enfermagem", "Informática"],
  };

  const COURSE_LABELS = {
    Eletrotécnica: "Técnico em Eletrotécnica",
    Enfermagem: "Técnico em Enfermagem",
    Informática: "Técnico em Informática",
  };

  let currentStep = 1;
  let formStarted = false;
  const formLoadedAt = Date.now();

  const nomeInput = document.getElementById("bolsao-nome");
  const nascimentoInput = document.getElementById("bolsao-nascimento");
  const cpfInput = document.getElementById("bolsao-cpf");
  const emailInput = document.getElementById("bolsao-email");
  const whatsappInput = document.getElementById("bolsao-whatsapp");

  const respNomeInput = document.getElementById("bolsao-resp-nome");
  const respCpfInput = document.getElementById("bolsao-resp-cpf");
  const respWhatsappInput = document.getElementById("bolsao-resp-whatsapp");
  const ageBanner = document.getElementById("bolsao-age-banner");
  const reqRespNome = document.getElementById("req-resp-nome");
  const reqRespCpf = document.getElementById("req-resp-cpf");
  const reqRespWhatsapp = document.getElementById("req-resp-whatsapp");

  const unidadeSelect = document.getElementById("bolsao-unidade");
  const cursoSelect = document.getElementById("bolsao-curso");
  const escolaridadeSelect = document.getElementById("bolsao-escolaridade");
  const unitCourseWarning = document.getElementById("bolsao-unit-course-warning");

  const reviewBox = document.getElementById("bolsao-review-box");
  const lgpdCheckbox = document.getElementById("bolsao-lgpd");
  const honeypotInput = document.getElementById("bolsao-website-hp");
  const submitErrorBox = document.getElementById("bolsao-submit-error");
  const submitBtn = document.getElementById("bolsao-submit-btn");

  const stepperNav = document.getElementById("bolsao-stepper-nav");
  const successBox = document.getElementById("bolsao-success");
  const protocolNumberEl = document.getElementById("bolsao-protocol-number");
  const protocolMetaEl = document.getElementById("bolsao-protocol-meta");
  const confirmationSummaryEl = document.getElementById("bolsao-confirmation-summary");
  const whatsappConfirmLink = document.getElementById("bolsao-whatsapp-confirm");
  const printBtn = document.getElementById("bolsao-print-btn");
  const newBtn = document.getElementById("bolsao-new-btn");

  function trackGA4(eventName, params = {}) {
    const payload = {
      form_id: "bolsao_cta",
      form_name: "Inscrição Bolsão do CTA",
      ...params,
    };
    if (typeof window.gtag === "function") {
      window.gtag("event", eventName, payload);
    }
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event: eventName, ...payload });
  }

  bolsaoForm.addEventListener(
    "focusin",
    () => {
      if (!formStarted) {
        formStarted = true;
        trackGA4("form_start", { step: currentStep });
        trackGA4("bolsao_form_start", { step: currentStep });
      }
    },
    { passive: true }
  );

  function onlyDigits(val) {
    return String(val || "").replace(/\D/g, "");
  }

  function formatCPF(val) {
    const d = onlyDigits(val).slice(0, 11);
    if (d.length > 9) {
      return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9, 11)}`;
    }
    if (d.length > 6) {
      return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
    }
    if (d.length > 3) {
      return `${d.slice(0, 3)}.${d.slice(3)}`;
    }
    return d;
  }

  function formatPhone(val) {
    const d = onlyDigits(val).slice(0, 11);
    if (d.length > 10) {
      return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7, 11)}`;
    }
    if (d.length > 6) {
      return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6, 10)}`;
    }
    if (d.length > 2) {
      return `(${d.slice(0, 2)}) ${d.slice(2)}`;
    }
    if (d.length > 0) {
      return `(${d}`;
    }
    return "";
  }

  function isValidCPF(raw) {
    const cpf = onlyDigits(raw);
    if (cpf.length !== 11) return false;
    if (/^(\d)\1{10}$/.test(cpf)) return false;

    let sum = 0;
    for (let i = 0; i < 9; i++) {
      sum += Number(cpf.charAt(i)) * (10 - i);
    }
    let rev = 11 - (sum % 11);
    if (rev === 10 || rev === 11) rev = 0;
    if (rev !== Number(cpf.charAt(9))) return false;

    sum = 0;
    for (let i = 0; i < 10; i++) {
      sum += Number(cpf.charAt(i)) * (11 - i);
    }
    rev = 11 - (sum % 11);
    if (rev === 10 || rev === 11) rev = 0;
    return rev === Number(cpf.charAt(10));
  }

  function calculateAge(dateStr) {
    if (!dateStr) return null;
    let year, month, day;
    if (dateStr.includes("/")) {
      const parts = dateStr.split("/");
      if (parts.length !== 3) return null;
      day = Number(parts[0]);
      month = Number(parts[1]) - 1;
      year = Number(parts[2]);
    } else if (dateStr.includes("-")) {
      const parts = dateStr.split("-");
      if (parts.length !== 3) return null;
      year = Number(parts[0]);
      month = Number(parts[1]) - 1;
      day = Number(parts[2]);
    } else {
      return null;
    }
    const birth = new Date(year, month, day);
    if (Number.isNaN(birth.getTime())) return null;

    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
      age--;
    }
    if (age < 0 || age > 120) return null;
    return age;
  }

  function isCandidateUnder18() {
    const age = calculateAge(nascimentoInput ? nascimentoInput.value : "");
    return age !== null ? age < 18 : true;
  }

  function updateGuardianRequirementUI() {
    const age = calculateAge(nascimentoInput ? nascimentoInput.value : "");
    const under18 = age === null || age < 18;

    if (respNomeInput) respNomeInput.required = under18;
    if (respCpfInput) respCpfInput.required = under18;
    if (respWhatsappInput) respWhatsappInput.required = under18;

    if (reqRespNome) reqRespNome.classList.toggle("icon-hidden", !under18);
    if (reqRespCpf) reqRespCpf.classList.toggle("icon-hidden", !under18);
    if (reqRespWhatsapp) reqRespWhatsapp.classList.toggle("icon-hidden", !under18);

    if (ageBanner) {
      if (age === null) {
        ageBanner.textContent =
          "Preencha os dados do responsável legal (obrigatório para candidatos menores de 18 anos).";
      } else if (under18) {
        ageBanner.textContent = `Candidato com ${age} anos (menor de 18 anos): o preenchimento dos dados do responsável legal é obrigatório.`;
      } else {
        ageBanner.textContent = `Candidato com ${age} anos (maior de 18 anos): os dados do responsável são opcionais. Você pode avançar para a Etapa 3.`;
      }
    }

    const step1NextBtn = document.getElementById("bolsao-step1-next");
    const step3PrevBtn = document.getElementById("bolsao-step3-prev");
    const step2Indicator = document.querySelector('[data-step-indicator="2"]');
    const step2Label = step2Indicator?.querySelector(".bolsao-step-indicator__label");
    const arrowSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>';

    if (age !== null && !under18) {
      if (step1NextBtn) step1NextBtn.innerHTML = `Continuar para Unidade e Curso ${arrowSvg}`;
      if (step3PrevBtn) step3PrevBtn.textContent = "Voltar aos Dados Pessoais";
      if (step2Indicator) step2Indicator.classList.add("bolsao-step-indicator--skipped");
      if (step2Label) step2Label.textContent = "Responsável (+18 opt.)";
    } else {
      if (step1NextBtn) step1NextBtn.innerHTML = `Continuar para Responsável ${arrowSvg}`;
      if (step3PrevBtn) step3PrevBtn.textContent = "Voltar ao Responsável";
      if (step2Indicator) step2Indicator.classList.remove("bolsao-step-indicator--skipped");
      if (step2Label) step2Label.textContent = "Responsável";
    }
  }

  function setFieldError(inputEl, errorId, hasError, customMsg) {
    const errEl = document.getElementById(errorId);
    if (inputEl) {
      const isSelect = inputEl.tagName === "SELECT";
      inputEl.classList.toggle(isSelect ? "form-select--error" : "form-input--error", hasError);
      inputEl.setAttribute("aria-invalid", hasError ? "true" : "false");
    }
    if (errEl) {
      if (customMsg) errEl.textContent = customMsg;
      errEl.classList.toggle("icon-hidden", !hasError);
    }
  }

  [cpfInput, respCpfInput].forEach((el) => {
    if (!el) return;
    el.addEventListener("input", (e) => {
      e.target.value = formatCPF(e.target.value);
    });
  });

  [whatsappInput, respWhatsappInput].forEach((el) => {
    if (!el) return;
    el.addEventListener("input", (e) => {
      e.target.value = formatPhone(e.target.value);
    });
  });

  if (nascimentoInput) {
    nascimentoInput.addEventListener("change", updateGuardianRequirementUI);
  }

  function syncCourseOptionsForUnit(selectedUnit, previousCourse) {
    if (!cursoSelect) return;
    const allowed = selectedUnit
      ? ALLOWED_COURSES_BY_UNIT[selectedUnit] || []
      : ["Eletrotécnica", "Enfermagem", "Informática"];

    const currentCourse = previousCourse !== undefined ? previousCourse : cursoSelect.value;

    cursoSelect.innerHTML = "";
    const placeholderOpt = document.createElement("option");
    placeholderOpt.value = "";
    placeholderOpt.textContent = "Selecione o curso";
    cursoSelect.appendChild(placeholderOpt);

    allowed.forEach((courseKey) => {
      const opt = document.createElement("option");
      opt.value = courseKey;
      opt.textContent = COURSE_LABELS[courseKey] || courseKey;
      cursoSelect.appendChild(opt);
    });

    if (currentCourse && allowed.includes(currentCourse)) {
      cursoSelect.value = currentCourse;
      if (unitCourseWarning) {
        unitCourseWarning.textContent = "";
        unitCourseWarning.classList.add("icon-hidden");
      }
    } else if (currentCourse && !allowed.includes(currentCourse)) {
      cursoSelect.value = "";
      if (unitCourseWarning) {
        unitCourseWarning.textContent = `Atenção: selecione um curso técnico disponível na Unidade Bangu (Eletrotécnica, Enfermagem ou Informática).`;
        unitCourseWarning.classList.remove("icon-hidden");
      }
    } else if (unitCourseWarning) {
      unitCourseWarning.textContent = "";
      unitCourseWarning.classList.add("icon-hidden");
    }
  }

  if (unidadeSelect) {
    unidadeSelect.value = "Bangu";
    unidadeSelect.addEventListener("change", () => {
      unidadeSelect.value = "Bangu";
      const prevCourse = cursoSelect ? cursoSelect.value : "";
      syncCourseOptionsForUnit("Bangu", prevCourse);
      setFieldError(unidadeSelect, "error-bolsao-unidade", false);
    });
  }

  if (cursoSelect) {
    cursoSelect.addEventListener("change", () => {
      if (cursoSelect.value && unitCourseWarning) {
        unitCourseWarning.classList.add("icon-hidden");
      }
      setFieldError(cursoSelect, "error-bolsao-curso", false);
    });
  }

  function normalizeUnitParam(_raw) {
    return "Bangu";
  }

  function normalizeCourseParam(raw) {
    if (!raw) return "";
    const clean = raw
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    if (clean.includes("eletro")) return "Eletrotécnica";
    if (clean.includes("enferm")) return "Enfermagem";
    if (clean.includes("inform")) return "Informática";
    return "";
  }

  // Pré-seleção via ?curso= na URL (unidade fixa em Bangu)
  const urlParams = new URLSearchParams(window.location.search);
  const preUnit = normalizeUnitParam(urlParams.get("unidade"));
  const preCourse = normalizeCourseParam(urlParams.get("curso"));

  if (unidadeSelect) {
    unidadeSelect.value = preUnit;
  }
  syncCourseOptionsForUnit(preUnit, preCourse);

  function validateStep(step) {
    let ok = true;

    if (step === 1) {
      const nomeVal = nomeInput ? nomeInput.value.trim() : "";
      const hasFullName = nomeVal.split(/\s+/).length >= 2 && nomeVal.length >= 5;
      setFieldError(nomeInput, "error-bolsao-nome", !hasFullName);
      if (!hasFullName) ok = false;

      const age = calculateAge(nascimentoInput ? nascimentoInput.value : "");
      const validAge = age !== null && age >= 10 && age <= 100;
      setFieldError(nascimentoInput, "error-bolsao-nascimento", !validAge);
      if (!validAge) ok = false;

      const emailVal = emailInput ? emailInput.value.trim() : "";
      const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailVal);
      setFieldError(emailInput, "error-bolsao-email", !emailValid);
      if (!emailValid) ok = false;

      const phoneDigits = onlyDigits(whatsappInput ? whatsappInput.value : "");
      const phoneValid = phoneDigits.length >= 10 && phoneDigits.length <= 11;
      setFieldError(whatsappInput, "error-bolsao-whatsapp", !phoneValid);
      if (!phoneValid) ok = false;

      updateGuardianRequirementUI();
    }

    if (step === 2) {
      updateGuardianRequirementUI();
      const under18 = isCandidateUnder18();
      const respNome = respNomeInput ? respNomeInput.value.trim() : "";
      const respCpf = respCpfInput ? respCpfInput.value.trim() : "";
      const respPhone = onlyDigits(respWhatsappInput ? respWhatsappInput.value : "");
      const candidateCpfDigits = onlyDigits(cpfInput ? cpfInput.value : "");
      const respCpfDigits = onlyDigits(respCpf);

      if (under18 || respNome || respPhone) {
        const validRespNome = respNome.split(/\s+/).length >= 2 && respNome.length >= 5;
        setFieldError(respNomeInput, "error-bolsao-resp-nome", !validRespNome);
        if (!validRespNome) ok = false;

        const validRespPhone = respPhone.length >= 10 && respPhone.length <= 11;
        setFieldError(respWhatsappInput, "error-bolsao-resp-whatsapp", !validRespPhone);
        if (!validRespPhone) ok = false;
      } else {
        setFieldError(respNomeInput, "error-bolsao-resp-nome", false);
        setFieldError(respWhatsappInput, "error-bolsao-resp-whatsapp", false);
      }
    }

    if (step === 3) {
      const unitVal = unidadeSelect ? unidadeSelect.value : "";
      const courseVal = cursoSelect ? cursoSelect.value : "";
      const escVal = escolaridadeSelect ? escolaridadeSelect.value : "";

      const validUnit = Boolean(ALLOWED_COURSES_BY_UNIT[unitVal]);
      setFieldError(unidadeSelect, "error-bolsao-unidade", !validUnit);
      if (!validUnit) ok = false;

      const allowedForUnit = ALLOWED_COURSES_BY_UNIT[unitVal] || [];
      const validCourse = Boolean(courseVal && allowedForUnit.includes(courseVal));
      setFieldError(
        cursoSelect,
        "error-bolsao-curso",
        !validCourse,
        "Selecione um curso técnico disponível na Unidade Bangu."
      );
      if (!validCourse) ok = false;

      setFieldError(escolaridadeSelect, "error-bolsao-escolaridade", !escVal);
      if (!escVal) ok = false;
    }

    if (step === 4) {
      const lgpdOk = Boolean(lgpdCheckbox && lgpdCheckbox.checked);
      setFieldError(lgpdCheckbox, "error-bolsao-lgpd", !lgpdOk);
      if (!lgpdOk) ok = false;
    }

    return ok;
  }

  function escapeHTML(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderReviewBox() {
    if (!reviewBox) return;
    const age = calculateAge(nascimentoInput ? nascimentoInput.value : "");
    const under18 = isCandidateUnder18();
    const respNome = respNomeInput ? respNomeInput.value.trim() : "";

    reviewBox.innerHTML = `
      <div class="bolsao-review-group">
        <div class="bolsao-review-group__head">
          <strong>1. Dados do Candidato</strong>
          <button type="button" class="bolsao-review-edit" data-goto-step="1">Editar Etapa 1</button>
        </div>
        <div class="bolsao-review-grid">
          <div><strong>Nome:</strong> ${escapeHTML(nomeInput?.value)}</div>
          <div><strong>Nascimento:</strong> ${escapeHTML(nascimentoInput?.value)}${age !== null ? ` (${age} anos)` : ""}</div>
          <div><strong>WhatsApp:</strong> ${escapeHTML(whatsappInput?.value)}</div>
          <div><strong>E-mail:</strong> ${escapeHTML(emailInput?.value)}</div>
        </div>
      </div>
      ${
        under18 || respNome
          ? `
      <div class="bolsao-review-group">
        <div class="bolsao-review-group__head">
          <strong>2. Responsável Legal ${under18 ? "(Obrigatório)" : "(Opcional)"}</strong>
          <button type="button" class="bolsao-review-edit" data-goto-step="2">Editar Etapa 2</button>
        </div>
        <div class="bolsao-review-grid">
          <div><strong>Nome:</strong> ${escapeHTML(respNomeInput?.value)}</div>
          <div><strong>WhatsApp:</strong> ${escapeHTML(respWhatsappInput?.value)}</div>
        </div>
      </div>`
          : ""
      }
      <div class="bolsao-review-group">
        <div class="bolsao-review-group__head">
          <strong>3. Unidade, Curso e Escolaridade</strong>
          <button type="button" class="bolsao-review-edit" data-goto-step="3">Editar Etapa 3</button>
        </div>
        <div class="bolsao-review-grid">
          <div><strong>Unidade:</strong> ${escapeHTML(unidadeSelect?.value)}</div>
          <div><strong>Curso:</strong> Técnico em ${escapeHTML(cursoSelect?.value)}</div>
          <div><strong>Escolaridade:</strong> ${escapeHTML(escolaridadeSelect?.value)}</div>
        </div>
      </div>
    `;

    reviewBox.querySelectorAll("[data-goto-step]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = Number(btn.getAttribute("data-goto-step"));
        if (target >= 1 && target <= 4) showStep(target);
      });
    });
  }

  function showStep(step) {
    currentStep = step;
    document.querySelectorAll(".bolsao-step-pane").forEach((pane) => {
      const paneStep = Number(pane.getAttribute("data-step"));
      pane.classList.toggle("icon-hidden", paneStep !== step);
    });

    document.querySelectorAll(".bolsao-step-indicator").forEach((ind) => {
      const indStep = Number(ind.getAttribute("data-step-indicator"));
      ind.classList.toggle("bolsao-step-indicator--active", indStep === step);
      ind.classList.toggle("bolsao-step-indicator--done", indStep < step);
      if (indStep === step) {
        ind.setAttribute("aria-current", "step");
      } else {
        ind.removeAttribute("aria-current");
      }
    });

    if (step === 2) updateGuardianRequirementUI();
    if (step === 4) renderReviewBox();

    const activePane = document.getElementById(`bolsao-step-${step}`);
    const firstInput = activePane?.querySelector("input, select, button");
    if (firstInput) firstInput.focus();
  }

  bolsaoForm.querySelectorAll("[data-next-step]").forEach((btn) => {
    btn.addEventListener("click", () => {
      let next = Number(btn.getAttribute("data-next-step"));
      if (validateStep(currentStep)) {
        // Se for maior de 18 anos e estiver avançando da Etapa 1, pula direto para a Etapa 3 (Unidade e Curso)
        if (currentStep === 1 && next === 2 && !isCandidateUnder18()) {
          next = 3;
        }
        showStep(next);
      } else {
        const activePane = document.getElementById(`bolsao-step-${currentStep}`);
        const firstInvalid = activePane?.querySelector("[aria-invalid='true']");
        if (firstInvalid) firstInvalid.focus();
      }
    });
  });

  bolsaoForm.querySelectorAll("[data-prev-step]").forEach((btn) => {
    btn.addEventListener("click", () => {
      let prev = Number(btn.getAttribute("data-prev-step"));
      // Se for maior de 18 anos e estiver voltando da Etapa 3, pula a Etapa 2 e volta para a 1
      if (currentStep === 3 && prev === 2 && !isCandidateUnder18()) {
        prev = 1;
      }
      showStep(prev);
    });
  });

  function getLocalDuplicateRegistry() {
    try {
      return JSON.parse(localStorage.getItem("cta_bolsao_inscricoes_v1") || "{}");
    } catch {
      return {};
    }
  }

  function saveLocalDuplicateRegistry(key, record) {
    try {
      const reg = getLocalDuplicateRegistry();
      reg[key] = record;
      localStorage.setItem("cta_bolsao_inscricoes_v1", JSON.stringify(reg));
    } catch {
      // ignore storage quota errors
    }
  }

  function generateUniqueProtocol() {
    const year = new Date().getFullYear();
    const randomPart = Math.floor(100000 + Math.random() * 900000);
    return `CTA-BOL-${year}-${randomPart}`;
  }

  bolsaoForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (submitErrorBox) {
      submitErrorBox.textContent = "";
      submitErrorBox.classList.add("icon-hidden");
    }

    // Proteção anti-spam: Honeypot ou preenchimento artificial (< 1.5s)
    if ((honeypotInput && honeypotInput.value.trim() !== "") || Date.now() - formLoadedAt < 1500) {
      trackGA4("form_submit_error", { reason: "spam_blocked" });
      trackGA4("bolsao_form_submit_error", { reason: "spam_blocked" });
      return;
    }

    for (let s = 1; s <= 4; s++) {
      if (!validateStep(s)) {
        showStep(s);
        trackGA4("form_submit_error", { reason: `validation_step_${s}` });
        trackGA4("bolsao_form_submit_error", { reason: `validation_step_${s}` });
        return;
      }
    }

    const edicaoBolsao =
      bolsaoForm.getAttribute("data-edicao") || "BOLSAO-CTA-2027";
    const apiUrl = (bolsaoForm.getAttribute("data-api-url") || "").trim();
    const emailClean = (emailInput ? emailInput.value.trim() : "").toLowerCase();
    const dedupeKey = `${edicaoBolsao}::${emailClean}`;

    const payload = {
      edicaoBolsao,
      nome: nomeInput.value.trim(),
      dataNascimento: nascimentoInput.value,
      idade: calculateAge(nascimentoInput.value),
      menorDeIdade: isCandidateUnder18(),
      email: emailClean,
      whatsapp: whatsappInput.value.trim(),
      responsavel: {
        nome: respNomeInput ? respNomeInput.value.trim() : "",
        whatsapp: respWhatsappInput ? respWhatsappInput.value.trim() : "",
      },
      unidade: unidadeSelect.value,
      curso: cursoSelect.value,
      escolaridade: escolaridadeSelect.value,
      consentimentoLgpd: Boolean(lgpdCheckbox && lgpdCheckbox.checked),
      website_url: honeypotInput ? honeypotInput.value : "",
      enviadoEm: new Date().toISOString(),
    };

    // Verificação de inscrição duplicada (mesmo e-mail + mesma edição do Bolsão)
    const localReg = getLocalDuplicateRegistry();
    if (localReg[dedupeKey]) {
      const prev = localReg[dedupeKey];
      if (submitErrorBox) {
        submitErrorBox.textContent = `Já existe uma inscrição registrada para o e-mail ${payload.email} nesta edição do Bolsão (Protocolo: ${prev.protocolo}). Não são permitidas inscrições duplicadas.`;
        submitErrorBox.classList.remove("icon-hidden");
      }
      trackGA4("form_submit_error", { reason: "duplicate_email", unidade: payload.unidade, curso: payload.curso });
      trackGA4("bolsao_form_submit_error", { reason: "duplicate_email", unidade: payload.unidade, curso: payload.curso });
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.setAttribute("aria-busy", "true");
    }

    try {
      let protocolo = generateUniqueProtocol();
      const hasConfiguredBackend =
        apiUrl && !apiUrl.startsWith("[PREENCHER") && /^https?:\/\/|^\/api\//i.test(apiUrl);

      if (hasConfiguredBackend) {
        const response = await fetch(apiUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || data.ok === false) {
          const errMsg =
            data.error ||
            "Não foi possível concluir sua inscrição no momento. Verifique os dados ou tente novamente.";
          throw new Error(errMsg);
        }
        if (data.protocolo) protocolo = data.protocolo;
      }

      // Grava inscrição do Bolsão no banco e exige confirmação real antes de exibir sucesso
      const firestoreConfig = window.CTA_SECRETARIA_CONFIG?.firebaseClientConfig;
      if (!firestoreConfig?.projectId || !firestoreConfig?.apiKey) {
        throw new Error("Serviço de inscrições indisponível no momento.");
      }
      const docId = protocolo.replace(/[^a-zA-Z0-9_-]/g, "_");
      const firestoreUrl = `https://firestore.googleapis.com/v1/projects/${firestoreConfig.projectId}/databases/(default)/documents/inscricoes_bolsao?documentId=${encodeURIComponent(docId)}&key=${encodeURIComponent(firestoreConfig.apiKey)}`;
      const fsResp = await fetch(firestoreUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fields: {
            protocolo: { stringValue: protocolo },
            nome: { stringValue: payload.nome },
            dataNascimento: { stringValue: payload.dataNascimento },
            email: { stringValue: payload.email },
            whatsapp: { stringValue: payload.whatsapp },
            responsavelNome: { stringValue: payload.responsavel.nome || "" },
            responsavelWhatsapp: { stringValue: payload.responsavel.whatsapp || "" },
            unidade: { stringValue: payload.unidade },
            curso: { stringValue: payload.curso },
            escolaridade: { stringValue: payload.escolaridade },
            edicaoBolsao: { stringValue: payload.edicaoBolsao },
            enviadoEm: { stringValue: payload.enviadoEm },
            consentimentoLgpd: { booleanValue: true }
          }
        })
      });
      if (!fsResp.ok) {
        throw new Error("Não foi possível registrar sua inscrição no Bolsão no momento.");
      }

      saveLocalDuplicateRegistry(dedupeKey, {
        protocolo,
        nome: payload.nome,
        email: payload.email,
        whatsapp: payload.whatsapp,
        unidade: payload.unidade,
        curso: payload.curso,
        escolaridade: payload.escolaridade,
        createdAt: payload.enviadoEm,
      });

      if (protocolNumberEl) protocolNumberEl.textContent = protocolo;
      if (protocolMetaEl) {
        protocolMetaEl.textContent = `Registrado em ${new Date().toLocaleString("pt-BR")} · Unidade ${payload.unidade} · Técnico em ${payload.curso}`;
      }

      if (confirmationSummaryEl) {
        confirmationSummaryEl.innerHTML = `
          <div><strong>Número de inscrição:</strong> ${escapeHTML(protocolo)}</div>
          <div><strong>Candidato(a):</strong> ${escapeHTML(payload.nome)}</div>
          <div><strong>E-mail de confirmação:</strong> ${escapeHTML(payload.email)}</div>
          <div><strong>WhatsApp:</strong> ${escapeHTML(payload.whatsapp)}</div>
          ${
            payload.responsavel.nome
              ? `<div><strong>Responsável legal:</strong> ${escapeHTML(payload.responsavel.nome)}</div>`
              : ""
          }
          <div><strong>Unidade escolhida:</strong> ${escapeHTML(payload.unidade)}</div>
          <div><strong>Curso pretendido:</strong> Técnico em ${escapeHTML(payload.curso)}</div>
          <div><strong>Escolaridade:</strong> ${escapeHTML(payload.escolaridade)}</div>
        `;
      }

      if (whatsappConfirmLink) {
        const wppText = encodeURIComponent(
          [
            `Olá, CTA! Concluí minha inscrição no Bolsão do CTA:`,
            `• Protocolo: ${protocolo}`,
            `• Candidato(a): ${payload.nome}`,
            `• Unidade: ${payload.unidade}`,
            `• Curso: Técnico em ${payload.curso}`,
          ].join("\n")
        );
        whatsappConfirmLink.setAttribute("href", `https://wa.me/5521994368367?text=${wppText}`);
      }

      bolsaoForm.classList.add("icon-hidden");
      if (stepperNav) stepperNav.classList.add("icon-hidden");
      if (successBox) {
        successBox.classList.remove("icon-hidden");
        successBox.focus();
        successBox.scrollIntoView({ behavior: "smooth", block: "center" });
      }

      trackGA4("form_submit_success", {
        protocolo,
        unidade: payload.unidade,
        curso: payload.curso,
      });
      trackGA4("bolsao_form_submit_success", {
        protocolo,
        unidade: payload.unidade,
        curso: payload.curso,
      });
    } catch (err) {
      if (submitErrorBox) {
        submitErrorBox.textContent =
          err && err.message
            ? err.message
            : "Ocorreu um erro ao enviar sua inscrição. Tente novamente.";
        submitErrorBox.classList.remove("icon-hidden");
      }
      trackGA4("form_submit_error", {
        reason: err && err.message ? err.message : "submit_exception",
        unidade: payload.unidade,
        curso: payload.curso,
      });
      trackGA4("bolsao_form_submit_error", {
        reason: err && err.message ? err.message : "submit_exception",
        unidade: payload.unidade,
        curso: payload.curso,
      });
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.removeAttribute("aria-busy");
      }
    }
  });

  if (printBtn) {
    printBtn.addEventListener("click", () => {
      window.print();
    });
  }

  if (newBtn) {
    newBtn.addEventListener("click", () => {
      bolsaoForm.reset();
      if (unidadeSelect) unidadeSelect.value = "Bangu";
      syncCourseOptionsForUnit("Bangu", "");
      updateGuardianRequirementUI();
      if (successBox) successBox.classList.add("icon-hidden");
      if (stepperNav) stepperNav.classList.remove("icon-hidden");
      bolsaoForm.classList.remove("icon-hidden");
      showStep(1);
    });
  }

});

// =========================================================================
// FASE B — SECRETARIA ONLINE E PAINEL
// Migrado integralmente para firebase-portal.js (Firebase Auth, Firestore e Storage).
// =========================================================================

document.addEventListener("DOMContentLoaded", () => {
  // =========================================================================
  // FASE C — GALERIA DE EVENTOS (eventos.html & destaque na Home)
  // =========================================================================
  function trackEventosGA4(eventName, params) {
    const payload = {
      page_path: window.location.pathname,
      ...(params || {})
    };
    if (typeof window.gtag === "function") {
      window.gtag("event", eventName, payload);
    }
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({
      event: eventName,
      ...payload
    });
  }

  // Disparo GA4 ao clicar em um card de evento na Home
  document.querySelectorAll("[data-ga-event-open]").forEach((linkEl) => {
    linkEl.addEventListener("click", () => {
      const eventId = linkEl.getAttribute("data-ga-event-open") || "";
      trackEventosGA4("event_open", {
        event_id: eventId,
        source: "home_featured"
      });
    });
  });

  const eventosGridEl = document.getElementById("eventos-grid");
  const eventosCatalogoView = document.getElementById("eventos-catalogo-view");
  const eventoDetalheSection = document.getElementById("evento-detalhe-section");

  if (eventosGridEl && eventosCatalogoView && eventoDetalheSection) {
    const filtroAnoEl = document.getElementById("eventos-filtro-ano");
    const filtroTipoEl = document.getElementById("eventos-filtro-tipo");
    const limparFiltrosBtn = document.getElementById("eventos-limpar-filtros");
    const voltarBtn = document.getElementById("evento-voltar-btn");
    const detTitulo = document.getElementById("evento-detalhe-titulo");
    const detTipo = document.getElementById("evento-detalhe-tipo");
    const detAno = document.getElementById("evento-detalhe-ano");
    const detData = document.getElementById("evento-detalhe-data");
    const detLocal = document.getElementById("evento-detalhe-local");
    const detDescricao = document.getElementById("evento-detalhe-descricao");
    const detContadorAlbum = document.getElementById("evento-detalhe-contador-album");
    const detFotosGrid = document.getElementById("evento-fotos-grid");

    // Elementos do Lightbox Acessível
    const lightboxEl = document.getElementById("eventos-lightbox");
    const lightboxTitle = document.getElementById("lightbox-title");
    const lightboxCounter = document.getElementById("lightbox-counter");
    const lightboxCloseBtn = document.getElementById("lightbox-close");
    const lightboxPrevBtn = document.getElementById("lightbox-prev");
    const lightboxNextBtn = document.getElementById("lightbox-next");
    const lightboxPicture = document.getElementById("lightbox-picture");
    const lightboxImg = document.getElementById("lightbox-img");
    const lightboxCaption = document.getElementById("lightbox-caption");
    const lightboxTouchStage = document.getElementById("lightbox-touch-stage");

    let listaEventos = [];
    let currentAlbumEvent = null;
    let currentPhotoIndex = 0;
    let lastFocusedPhotoTrigger = null;
    let touchStartX = 0;
    let touchStartY = 0;

    async function loadEventosData() {
      try {
        const resp = await fetch("eventos.json", { cache: "no-cache" });
        if (resp.ok) {
          const json = await resp.json();
          if (json && Array.isArray(json.eventos)) {
            return json.eventos.filter((ev) => ev && !ev.oculto);
          }
        }
      } catch (_e) {
        // Fallback para script inline quando aberto via file://
      }
      const fallbackEl = document.getElementById("eventos-data-fallback");
      if (fallbackEl) {
        try {
          const parsed = JSON.parse(fallbackEl.textContent || "{}");
          return Array.isArray(parsed.eventos) ? parsed.eventos.filter((ev) => ev && !ev.oculto) : [];
        } catch (_err) {
          return [];
        }
      }
      return [];
    }

    function createResponsivePicture(mediaObj, cssClass, lazy) {
      const pic = document.createElement("picture");
      if (mediaObj.avifSrcset) {
        const sAvif = document.createElement("source");
        sAvif.type = "image/avif";
        sAvif.srcset = mediaObj.avifSrcset;
        if (mediaObj.sizes) sAvif.sizes = mediaObj.sizes;
        pic.appendChild(sAvif);
      }
      if (mediaObj.webpSrcset) {
        const sWebp = document.createElement("source");
        sWebp.type = "image/webp";
        sWebp.srcset = mediaObj.webpSrcset;
        if (mediaObj.sizes) sWebp.sizes = mediaObj.sizes;
        pic.appendChild(sWebp);
      }
      const img = document.createElement("img");
      if (cssClass) img.className = cssClass;
      img.src = mediaObj.thumb || mediaObj.src || mediaObj.full || "";
      img.alt = mediaObj.alt || "";
      img.width = Number(mediaObj.width) || 1200;
      img.height = Number(mediaObj.height) || 800;
      if (lazy) {
        img.loading = "lazy";
        img.decoding = "async";
      }
      pic.appendChild(img);
      return pic;
    }

    function populateFilters(eventos) {
      const anos = Array.from(new Set(eventos.map((e) => e.ano).filter(Boolean)));
      const tipos = Array.from(new Set(eventos.map((e) => e.tipo).filter(Boolean)));

      if (filtroAnoEl) {
        filtroAnoEl.innerHTML = '<option value="">Todos os anos</option>';
        anos.forEach((ano) => {
          const opt = document.createElement("option");
          opt.value = ano;
          opt.textContent = ano;
          filtroAnoEl.appendChild(opt);
        });
      }

      if (filtroTipoEl) {
        filtroTipoEl.innerHTML = '<option value="">Todos os tipos</option>';
        tipos.forEach((tipo) => {
          const opt = document.createElement("option");
          opt.value = tipo;
          opt.textContent = tipo;
          filtroTipoEl.appendChild(opt);
        });
      }
    }

    function renderCatalogGrid() {
      const anoSel = filtroAnoEl ? filtroAnoEl.value : "";
      const tipoSel = filtroTipoEl ? filtroTipoEl.value : "";

      const filtrados = listaEventos.filter((ev) => {
        if (anoSel && ev.ano !== anoSel) return false;
        if (tipoSel && ev.tipo !== tipoSel) return false;
        return true;
      });

      eventosGridEl.innerHTML = "";

      if (filtrados.length === 0) {
        const emptyBox = document.createElement("div");
        emptyBox.className = "evento-empty-box";
        emptyBox.innerHTML =
          "<strong>Nenhum evento encontrado para o filtro selecionado</strong><p>Clique em 'Limpar filtros' para visualizar todos os eventos disponíveis.</p>";
        eventosGridEl.appendChild(emptyBox);
        return;
      }

      filtrados.forEach((ev) => {
        const fotosCount = Array.isArray(ev.fotos) ? ev.fotos.length : 0;
        const hasCover = Boolean(ev.capa && ev.capa.src);

        const article = document.createElement("article");
        article.className = "life-card evento-card";

        const mediaLink = document.createElement("a");
        mediaLink.href = `#${ev.id}`;
        mediaLink.className = "evento-card__media-link";

        const mediaWrap = document.createElement("div");
        mediaWrap.className = `life-card__media${hasCover ? "" : " evento-card__media--placeholder"}`;

        if (hasCover) {
          const pic = createResponsivePicture(
            {
              src: ev.capa.src,
              webpSrcset: ev.capa.webpSrcset,
              avifSrcset: ev.capa.avifSrcset,
              width: ev.capa.width || 1200,
              height: ev.capa.height || 800,
              alt: ev.capa.alt || ev.titulo
            },
            "",
            true
          );
          mediaWrap.appendChild(pic);
        } else {
          const ph = document.createElement("div");
          ph.className = "evento-placeholder-cover";
          ph.innerHTML = `<span class="evento-placeholder-cover__badge">Em breve</span><strong>${ev.titulo}</strong><span>Fotos em organização</span>`;
          mediaWrap.appendChild(ph);
        }

        const hasCleanText = (val) => Boolean(val && !String(val).trim().startsWith("[PREENCHER"));

        if (hasCleanText(ev.ano)) {
          const yearTag = document.createElement("span");
          yearTag.className = "life-card__tag";
          yearTag.textContent = ev.ano;
          mediaWrap.appendChild(yearTag);
        }
        mediaLink.appendChild(mediaWrap);

        const body = document.createElement("div");
        body.className = "life-card__body";

        if (hasCleanText(ev.tipo)) {
          const metaSpan = document.createElement("span");
          metaSpan.className = "life-card__meta";
          metaSpan.textContent = ev.tipo;
          body.appendChild(metaSpan);
        }

        const h3 = document.createElement("h3");
        h3.textContent = ev.titulo;
        body.appendChild(h3);

        if (hasCleanText(ev.descricaoCurta)) {
          const p = document.createElement("p");
          p.textContent = ev.descricaoCurta;
          body.appendChild(p);
        }

        const cta = document.createElement("a");
        cta.href = `#${ev.id}`;
        cta.className = "evento-card__cta";
        cta.textContent =
          fotosCount > 0 ? `Abrir álbum (${fotosCount} fotos)` : "Em breve — Ver detalhes";

        body.appendChild(cta);

        article.appendChild(mediaLink);
        article.appendChild(body);
        eventosGridEl.appendChild(article);
      });
    }

    // Renderizar seção detalhada do evento sob demanda
    function openEventAlbum(slug) {
      const ev = listaEventos.find((item) => item.id === slug);
      if (!ev) {
        closeEventAlbum();
        return;
      }

      currentAlbumEvent = ev;
      const fotos = Array.isArray(ev.fotos) ? ev.fotos : [];

      const hasCleanVal = (val) => Boolean(val && !String(val).trim().startsWith("[PREENCHER"));

      if (detTitulo) detTitulo.textContent = ev.titulo;
      if (detTipo) {
        detTipo.textContent = hasCleanVal(ev.tipo) ? ev.tipo : "";
        detTipo.classList.toggle("icon-hidden", !hasCleanVal(ev.tipo));
      }
      if (detAno) {
        detAno.textContent = hasCleanVal(ev.ano) ? `Ano: ${ev.ano}` : "";
        detAno.classList.toggle("icon-hidden", !hasCleanVal(ev.ano));
      }
      if (detData) {
        detData.textContent = hasCleanVal(ev.data) ? `Data: ${ev.data}` : "";
        detData.classList.toggle("icon-hidden", !hasCleanVal(ev.data));
      }
      if (detLocal) {
        detLocal.textContent = hasCleanVal(ev.local) ? `Local: ${ev.local}` : "";
        detLocal.classList.toggle("icon-hidden", !hasCleanVal(ev.local));
      }
      if (detDescricao) {
        const descText = hasCleanVal(ev.descricaoCompleta)
          ? ev.descricaoCompleta
          : hasCleanVal(ev.descricaoCurta)
          ? ev.descricaoCurta
          : "";
        detDescricao.textContent = descText;
        detDescricao.classList.toggle("icon-hidden", !descText);
      }
      if (detContadorAlbum) {
        detContadorAlbum.textContent =
          fotos.length > 0 ? `${fotos.length} fotos disponíveis` : "Álbum em breve";
      }

      if (detFotosGrid) {
        detFotosGrid.innerHTML = "";
        if (fotos.length === 0) {
          const empty = document.createElement("div");
          empty.className = "evento-empty-box";
          empty.innerHTML =
            '<span class="evento-placeholder-cover__badge">Em breve</span><strong>Fotos deste evento em preparação</strong><p>Os registros fotográficos oficiais serão publicados em breve nesta galeria.</p>';
          detFotosGrid.appendChild(empty);
        } else {
          fotos.forEach((foto, idx) => {
            const figure = document.createElement("figure");
            figure.className = "evento-foto-card";

            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "evento-foto-btn";
            btn.setAttribute(
              "aria-label",
              `Ampliar foto ${idx + 1} de ${fotos.length}: ${foto.legenda || ev.titulo}`
            );

            const pic = createResponsivePicture(foto, "", true);
            const zoomBadge = document.createElement("span");
            zoomBadge.className = "evento-foto-btn__zoom";
            zoomBadge.textContent = `Ampliar (${idx + 1}/${fotos.length})`;

            btn.appendChild(pic);
            btn.appendChild(zoomBadge);

            btn.addEventListener("click", () => {
              openLightbox(ev, idx, btn);
            });

            const caption = document.createElement("figcaption");
            const cleanLegenda = hasCleanVal(foto.legenda) ? foto.legenda : "";
            caption.textContent = cleanLegenda;
            caption.classList.toggle("icon-hidden", !cleanLegenda);

            figure.appendChild(btn);
            figure.appendChild(caption);
            detFotosGrid.appendChild(figure);
          });
        }
      }

      eventosCatalogoView.classList.add("icon-hidden");
      eventoDetalheSection.classList.remove("icon-hidden");
      eventoDetalheSection.focus();
      window.scrollTo({ top: 0, behavior: "smooth" });

      trackEventosGA4("event_open", {
        event_id: ev.id,
        event_title: ev.titulo,
        photos_count: fotos.length
      });
    }

    function closeEventAlbum() {
      currentAlbumEvent = null;
      eventoDetalheSection.classList.add("icon-hidden");
      eventosCatalogoView.classList.remove("icon-hidden");
      if (detFotosGrid) detFotosGrid.innerHTML = "";
    }

    // Lightbox acessível: abertura, navegação, foco preso e swipe
    function updateLightboxSlide() {
      if (!currentAlbumEvent || !Array.isArray(currentAlbumEvent.fotos)) return;
      const total = currentAlbumEvent.fotos.length;
      if (total === 0) return;

      currentPhotoIndex = (currentPhotoIndex + total) % total;
      const foto = currentAlbumEvent.fotos[currentPhotoIndex];

      if (lightboxTitle) {
        lightboxTitle.textContent = currentAlbumEvent.titulo;
      }
      if (lightboxCounter) {
        lightboxCounter.textContent = `${currentPhotoIndex + 1} / ${total}`;
      }
      if (lightboxPicture && lightboxImg) {
        lightboxPicture.querySelectorAll("source").forEach((s) => s.remove());
        if (foto.avifSrcset) {
          const sAvif = document.createElement("source");
          sAvif.type = "image/avif";
          sAvif.srcset = foto.avifSrcset;
          lightboxPicture.insertBefore(sAvif, lightboxImg);
        }
        if (foto.webpSrcset) {
          const sWebp = document.createElement("source");
          sWebp.type = "image/webp";
          sWebp.srcset = foto.webpSrcset;
          lightboxPicture.insertBefore(sWebp, lightboxImg);
        }
        lightboxImg.src = foto.full || foto.thumb || "";
        lightboxImg.alt = foto.alt || foto.legenda || currentAlbumEvent.titulo;
        lightboxImg.width = Number(foto.width) || 1200;
        lightboxImg.height = Number(foto.height) || 800;
      }
      if (lightboxCaption) {
        lightboxCaption.textContent = foto.legenda || "";
      }
    }

    function openLightbox(ev, photoIdx, triggerBtn) {
      if (!lightboxEl || !ev || !Array.isArray(ev.fotos) || ev.fotos.length === 0) return;
      currentAlbumEvent = ev;
      currentPhotoIndex = photoIdx;
      lastFocusedPhotoTrigger = triggerBtn || document.activeElement;

      updateLightboxSlide();
      lightboxEl.classList.remove("icon-hidden");
      document.body.style.overflow = "hidden";

      if (lightboxCloseBtn) {
        lightboxCloseBtn.focus();
      }

      const foto = ev.fotos[currentPhotoIndex];
      trackEventosGA4("lightbox_open", {
        event_id: ev.id,
        event_title: ev.titulo,
        photo_id: foto ? foto.id : String(photoIdx + 1),
        photo_index: photoIdx + 1,
        photo_total: ev.fotos.length
      });
    }

    function closeLightbox() {
      if (!lightboxEl || lightboxEl.classList.contains("icon-hidden")) return;
      lightboxEl.classList.add("icon-hidden");
      document.body.style.overflow = "";
      if (lastFocusedPhotoTrigger && typeof lastFocusedPhotoTrigger.focus === "function") {
        lastFocusedPhotoTrigger.focus();
      }
    }

    if (lightboxCloseBtn) {
      lightboxCloseBtn.addEventListener("click", closeLightbox);
    }
    if (lightboxEl) {
      lightboxEl.addEventListener("click", (e) => {
        if (e.target && e.target.getAttribute("data-lightbox-close") === "true") {
          closeLightbox();
        }
      });
    }
    if (lightboxPrevBtn) {
      lightboxPrevBtn.addEventListener("click", () => {
        currentPhotoIndex -= 1;
        updateLightboxSlide();
      });
    }
    if (lightboxNextBtn) {
      lightboxNextBtn.addEventListener("click", () => {
        currentPhotoIndex += 1;
        updateLightboxSlide();
      });
    }

    // Navegação por teclado (Setas, Escape e Foco Preso dentro do Lightbox)
    document.addEventListener("keydown", (e) => {
      if (!lightboxEl || lightboxEl.classList.contains("icon-hidden")) return;

      if (e.key === "Escape") {
        e.preventDefault();
        closeLightbox();
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        currentPhotoIndex -= 1;
        updateLightboxSlide();
        return;
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        currentPhotoIndex += 1;
        updateLightboxSlide();
        return;
      }
      if (e.key === "Home") {
        e.preventDefault();
        currentPhotoIndex = 0;
        updateLightboxSlide();
        return;
      }
      if (e.key === "End" && currentAlbumEvent && Array.isArray(currentAlbumEvent.fotos)) {
        e.preventDefault();
        currentPhotoIndex = currentAlbumEvent.fotos.length - 1;
        updateLightboxSlide();
        return;
      }
      if (e.key === "Tab") {
        const focusables = [lightboxCloseBtn, lightboxPrevBtn, lightboxNextBtn].filter(Boolean);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    });

    // Suporte a gesto de deslizar (swipe) no celular
    if (lightboxTouchStage) {
      lightboxTouchStage.addEventListener(
        "touchstart",
        (e) => {
          if (!e.changedTouches || !e.changedTouches[0]) return;
          touchStartX = e.changedTouches[0].clientX;
          touchStartY = e.changedTouches[0].clientY;
        },
        { passive: true }
      );

      lightboxTouchStage.addEventListener(
        "touchend",
        (e) => {
          if (!e.changedTouches || !e.changedTouches[0]) return;
          const dx = e.changedTouches[0].clientX - touchStartX;
          const dy = e.changedTouches[0].clientY - touchStartY;
          if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
            if (dx < 0) {
              currentPhotoIndex += 1;
            } else {
              currentPhotoIndex -= 1;
            }
            updateLightboxSlide();
          }
        },
        { passive: true }
      );
    }

    function syncRouteFromHashOrQuery() {
      const hashSlug = (window.location.hash || "").replace(/^#/, "").trim().toLowerCase();
      const params = new URLSearchParams(window.location.search);
      const querySlug = (params.get("id") || "").trim().toLowerCase();
      const targetSlug = hashSlug || querySlug;

      if (targetSlug && listaEventos.some((e) => e.id === targetSlug)) {
        openEventAlbum(targetSlug);
      } else {
        closeEventAlbum();
      }
    }

    if (voltarBtn) {
      voltarBtn.addEventListener("click", (e) => {
        e.preventDefault();
        if (window.location.hash) {
          history.pushState("", document.title, window.location.pathname);
        }
        closeEventAlbum();
      });
    }

    window.addEventListener("hashchange", syncRouteFromHashOrQuery);

    [filtroAnoEl, filtroTipoEl].forEach((sel) => {
      if (sel) {
        sel.addEventListener("change", renderCatalogGrid);
      }
    });

    if (limparFiltrosBtn) {
      limparFiltrosBtn.addEventListener("click", () => {
        if (filtroAnoEl) filtroAnoEl.value = "";
        if (filtroTipoEl) filtroTipoEl.value = "";
        renderCatalogGrid();
      });
    }

    loadEventosData().then((eventos) => {
      listaEventos = eventos;
      populateFilters(listaEventos);
      renderCatalogGrid();
      syncRouteFromHashOrQuery();
    });
  }
});
