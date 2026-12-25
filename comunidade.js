/**
 * ============================================================================
 * COMUNIDADE CTA — Notícias Públicas para Pais e Alunos + Curtidas
 * 100% compatível com plano gratuito Spark do Firebase
 * ============================================================================
 * - Leitura aberta (sem login) da coleção `comunidade_posts`
 * - Curtidas com 1 clique via Autenticação Anônima sob demanda (ou sessão ativa)
 * - Contador atômico validado no servidor via WriteBatch + `curtidas/{uid}`
 * - Alimenta `comunidade.html` (feed completo) e `#comunidade` na Home (3 últimos)
 */
(function () {
  "use strict";

  const PAGE_SIZE = 9;
  const LOCAL_LIKES_KEY = "cta_comunidade_likes_v1";

  function formatDateBR(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "long",
      year: "numeric"
    });
  }

  function getLocalLikesMap() {
    try {
      const raw = localStorage.getItem(LOCAL_LIKES_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  function setLocalLike(postId, liked) {
    try {
      const map = getLocalLikesMap();
      if (liked) {
        map[postId] = true;
      } else {
        delete map[postId];
      }
      localStorage.setItem(LOCAL_LIKES_KEY, JSON.stringify(map));
    } catch {
      // ignora erro de armazenamento local
    }
  }

  function createHeartSvg() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2.1");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute(
      "d",
      "M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"
    );
    svg.appendChild(path);
    return svg;
  }

  function getFirebaseServices() {
    const cfg = window.CTA_SECRETARIA_CONFIG?.firebaseClientConfig;
    if (!cfg || !cfg.projectId || !cfg.apiKey || typeof window.firebase === "undefined") {
      return null;
    }
    if (!window.firebase.apps.length) {
      window.firebase.initializeApp(cfg);
    }
    return {
      auth: window.firebase.auth(),
      db: window.firebase.firestore()
    };
  }

  document.addEventListener("DOMContentLoaded", () => {
    const fullFeedEl = document.getElementById("comunidade-feed");
    const homeFeedEl = document.getElementById("home-comunidade-dinamica");
    if (!fullFeedEl && !homeFeedEl) return;

    const services = getFirebaseServices();
    const statusMsgEl = document.getElementById("comunidade-status-msg");
    const feedbackEl = document.getElementById("comunidade-feedback");
    const loadMoreWrap = document.getElementById("comunidade-load-more-wrap");
    const loadMoreBtn = document.getElementById("comunidade-load-more-btn");
    const homeFallbackGrid = document.getElementById("community-grid");

    if (!services) {
      if (statusMsgEl) {
        statusMsgEl.textContent = "Não foi possível carregar as notícias no momento.";
      }
      return;
    }

    const { auth, db } = services;
    let allPosts = [];
    let visibleCount = PAGE_SIZE;
    const likedState = getLocalLikesMap();
    const pendingLikeIds = new Set();

    function showFeedback(message, isError) {
      if (!feedbackEl) return;
      feedbackEl.textContent = message;
      feedbackEl.className = isError
        ? "bolsao-alert bolsao-alert--error"
        : "bolsao-alert bolsao-alert--success";
      feedbackEl.classList.remove("icon-hidden");
      window.setTimeout(() => {
        feedbackEl.classList.add("icon-hidden");
      }, 4500);
    }

    async function ensureAuthUidForLike() {
      if (auth.currentUser && auth.currentUser.uid) {
        return auth.currentUser.uid;
      }
      const cred = await auth.signInAnonymously();
      return cred.user.uid;
    }

    async function syncUserLikesFromServer(posts) {
      const user = auth.currentUser;
      if (!user || !user.uid || posts.length === 0) return;

      await Promise.all(
        posts.map(async (post) => {
          try {
            const snap = await db
              .collection("comunidade_posts")
              .doc(post.id)
              .collection("curtidas")
              .doc(user.uid)
              .get();
            const isLiked = snap.exists;
            likedState[post.id] = isLiked;
            setLocalLike(post.id, isLiked);
            updateLikeButtonUI(post.id);
          } catch {
            // mantém estado local em caso de falha de rede
          }
        })
      );
    }

    function updateLikeButtonUI(postId) {
      const post = allPosts.find((p) => p.id === postId);
      if (!post) return;
      const isLiked = Boolean(likedState[postId]);
      const count = Math.max(0, Number(post.curtidasCount) || 0);

      document.querySelectorAll(`[data-like-post="${postId}"]`).forEach((btn) => {
        btn.classList.toggle("comunidade-like-btn--active", isLiked);
        btn.setAttribute("aria-pressed", isLiked ? "true" : "false");
        const labelEl = btn.querySelector(".comunidade-like-btn__label");
        const countEl = btn.querySelector(".comunidade-like-btn__count");
        if (labelEl) labelEl.textContent = isLiked ? "Curtido" : "Curtir";
        if (countEl) countEl.textContent = String(count);
      });
    }

    async function toggleLike(post) {
      if (!post || !post.id || pendingLikeIds.has(post.id)) return;
      pendingLikeIds.add(post.id);

      const postId = post.id;
      const buttons = Array.from(document.querySelectorAll(`[data-like-post="${postId}"]`));
      buttons.forEach((b) => {
        b.disabled = true;
      });

      try {
        const uid = await ensureAuthUidForLike();
        const postRef = db.collection("comunidade_posts").doc(postId);
        const likeRef = postRef.collection("curtidas").doc(uid);
        const likeSnap = await likeRef.get();
        const batch = db.batch();

        if (likeSnap.exists) {
          batch.delete(likeRef);
          batch.update(postRef, {
            curtidasCount: window.firebase.firestore.FieldValue.increment(-1)
          });
          await batch.commit();
          post.curtidasCount = Math.max(0, (Number(post.curtidasCount) || 1) - 1);
          likedState[postId] = false;
          setLocalLike(postId, false);
        } else {
          batch.set(likeRef, { criadoEm: new Date().toISOString() });
          batch.update(postRef, {
            curtidasCount: window.firebase.firestore.FieldValue.increment(1)
          });
          await batch.commit();
          post.curtidasCount = Math.max(0, Number(post.curtidasCount) || 0) + 1;
          likedState[postId] = true;
          setLocalLike(postId, true);
        }

        updateLikeButtonUI(postId);
      } catch (err) {
        console.error("Erro ao registrar curtida:", err);
        const msg =
          err && err.code === "auth/operation-not-allowed"
            ? "As curtidas estão sendo ativadas pela equipe técnica. Tente novamente em breve."
            : "Não foi possível registrar sua curtida agora. Verifique sua conexão e tente novamente.";
        showFeedback(msg, true);
      } finally {
        pendingLikeIds.delete(postId);
        buttons.forEach((b) => {
          b.disabled = false;
        });
      }
    }

    function buildPostCard(post, isCompactHome) {
      const article = document.createElement("article");
      article.className = isCompactHome
        ? "life-card comunidade-post-card comunidade-post-card--home"
        : "comunidade-post-card";
      article.id = `post-${post.id}`;

      if (post.fotoUrl && /^https?:\/\//i.test(post.fotoUrl)) {
        const media = document.createElement("div");
        media.className = "comunidade-post-card__media";

        const img = document.createElement("img");
        img.src = post.fotoUrl;
        img.alt = post.titulo || "Foto de notícia da Comunidade CTA";
        img.loading = "lazy";
        img.decoding = "async";
        media.appendChild(img);

        if (post.fixado) {
          const badge = document.createElement("span");
          badge.className = "comunidade-post-card__pin";
          badge.textContent = "Destaque";
          media.appendChild(badge);
        }

        article.appendChild(media);
      }

      const body = document.createElement("div");
      body.className = "comunidade-post-card__body";

      const meta = document.createElement("div");
      meta.className = "comunidade-post-card__meta";

      const cat = document.createElement("span");
      cat.className = "comunidade-post-card__cat";
      cat.textContent = post.categoria || "Notícias da Escola";
      meta.appendChild(cat);

      if (post.fixado && !post.fotoUrl) {
        const pinPill = document.createElement("span");
        pinPill.className = "comunidade-post-card__pin-inline";
        pinPill.textContent = "Destaque";
        meta.appendChild(pinPill);
      }

      const dateEl = document.createElement("time");
      dateEl.className = "comunidade-post-card__date";
      if (post.criadoEm) dateEl.setAttribute("datetime", post.criadoEm);
      dateEl.textContent = formatDateBR(post.criadoEm);
      meta.appendChild(dateEl);

      const title = document.createElement("h3");
      title.textContent = post.titulo || "Notícia CTA";

      body.appendChild(meta);
      body.appendChild(title);

      if (post.resumo) {
        const summary = document.createElement("p");
        summary.className = "comunidade-post-card__summary";
        summary.textContent = post.resumo;
        body.appendChild(summary);
      }

      const content = document.createElement("p");
      content.className = "comunidade-post-card__text";
      const rawText = String(post.conteudo || "");
      content.textContent =
        isCompactHome && rawText.length > 220 ? `${rawText.slice(0, 217).trim()}...` : rawText;
      body.appendChild(content);

      const footer = document.createElement("div");
      footer.className = "comunidade-post-card__footer";

      const likeBtn = document.createElement("button");
      likeBtn.type = "button";
      likeBtn.className = "comunidade-like-btn";
      likeBtn.setAttribute("data-like-post", post.id);
      const isLiked = Boolean(likedState[post.id]);
      if (isLiked) likeBtn.classList.add("comunidade-like-btn--active");
      likeBtn.setAttribute("aria-pressed", isLiked ? "true" : "false");

      likeBtn.appendChild(createHeartSvg());

      const labelSpan = document.createElement("span");
      labelSpan.className = "comunidade-like-btn__label";
      labelSpan.textContent = isLiked ? "Curtido" : "Curtir";
      likeBtn.appendChild(labelSpan);

      const countSpan = document.createElement("span");
      countSpan.className = "comunidade-like-btn__count";
      countSpan.textContent = String(Math.max(0, Number(post.curtidasCount) || 0));
      likeBtn.appendChild(countSpan);

      likeBtn.addEventListener("click", () => {
        toggleLike(post);
      });

      footer.appendChild(likeBtn);

      if (isCompactHome) {
        const readMore = document.createElement("a");
        readMore.className = "text-link comunidade-post-card__more";
        readMore.href = `comunidade.html#post-${encodeURIComponent(post.id)}`;
        readMore.textContent = "Ler na Comunidade";
        footer.appendChild(readMore);
      }

      body.appendChild(footer);
      article.appendChild(body);
      return article;
    }

    function renderFullFeed() {
      if (!fullFeedEl) return;
      fullFeedEl.innerHTML = "";

      if (allPosts.length === 0) {
        if (statusMsgEl) {
          statusMsgEl.textContent = "Em breve, novidades e notícias oficiais da Unidade Bangu aparecerão aqui.";
        }
        const empty = document.createElement("div");
        empty.className = "comunidade-empty-card";
        const h3 = document.createElement("h3");
        h3.textContent = "Nenhuma notícia publicada ainda";
        const p = document.createElement("p");
        p.textContent =
          "A equipe do CTA Escola Técnica publicará aqui notícias, conquistas de alunos, fotos de atividades e comunicados abertos para pais e estudantes.";
        empty.appendChild(h3);
        empty.appendChild(p);
        fullFeedEl.appendChild(empty);
        if (loadMoreWrap) loadMoreWrap.classList.add("icon-hidden");
        return;
      }

      if (statusMsgEl) {
        const total = allPosts.length;
        statusMsgEl.textContent =
          total === 1
            ? "1 notícia publicada para pais e alunos."
            : `${total} notícias publicadas para pais e alunos.`;
      }

      const slice = allPosts.slice(0, visibleCount);
      slice.forEach((post) => {
        fullFeedEl.appendChild(buildPostCard(post, false));
      });

      if (loadMoreWrap) {
        loadMoreWrap.classList.toggle("icon-hidden", visibleCount >= allPosts.length);
      }

      if (window.location.hash && window.location.hash.startsWith("#post-")) {
        const target = document.getElementById(window.location.hash.slice(1));
        if (target) {
          target.classList.add("comunidade-post-card--highlight");
          target.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }
    }

    function renderHomePreview() {
      if (!homeFeedEl) return;
      const latest = allPosts.slice(0, 3);
      if (latest.length === 0) {
        homeFeedEl.classList.add("icon-hidden");
        if (homeFallbackGrid) homeFallbackGrid.classList.remove("icon-hidden");
        return;
      }

      homeFeedEl.innerHTML = "";
      latest.forEach((post) => {
        homeFeedEl.appendChild(buildPostCard(post, true));
      });
      homeFeedEl.classList.remove("icon-hidden");
      if (homeFallbackGrid) homeFallbackGrid.classList.add("icon-hidden");
    }

    if (loadMoreBtn) {
      loadMoreBtn.addEventListener("click", () => {
        visibleCount += PAGE_SIZE;
        renderFullFeed();
      });
    }

    async function loadPosts() {
      try {
        const snap = await db
          .collection("comunidade_posts")
          .orderBy("criadoEm", "desc")
          .limit(60)
          .get();

        allPosts = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => {
            const pinDiff = (b.fixado ? 1 : 0) - (a.fixado ? 1 : 0);
            if (pinDiff !== 0) return pinDiff;
            return String(b.criadoEm || "").localeCompare(String(a.criadoEm || ""));
          });

        renderFullFeed();
        renderHomePreview();
        await syncUserLikesFromServer(allPosts.slice(0, visibleCount));
      } catch (err) {
        console.error("Erro ao carregar notícias da Comunidade:", err);
        if (statusMsgEl) {
          statusMsgEl.textContent = "Não foi possível carregar as notícias no momento.";
        }
      }
    }

    auth.onAuthStateChanged(() => {
      if (allPosts.length > 0) {
        syncUserLikesFromServer(allPosts.slice(0, visibleCount));
      }
    });

    loadPosts();
  });
})();
