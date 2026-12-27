import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

(function () {
  'use strict';

  const STANDALONE_URL = new URL(window.location.href);
  if (STANDALONE_URL.hostname === '127.0.0.1') {
    STANDALONE_URL.hostname = 'localhost';
    window.location.replace(STANDALONE_URL.toString());
    return;
  }

  const ADMIN_EMAIL = 'xxc20070706@gmail.com';
  const COLLECTION = 'guestbookMessages';
  const MAX_CONTENT = 500;
  const MAX_NAME = 24;
  const MAX_LIKES = 200;

  const app = initializeApp(firebaseConfig);
  const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
  const auth = getAuth(app);
  const provider = new GoogleAuthProvider();

  const LOCALE = (document.documentElement.lang || '').toLowerCase();
  const LANG = LOCALE.startsWith('en') ? 'en'
    : LOCALE.startsWith('ja') ? 'ja'
    : (LOCALE.startsWith('zh-tw') || LOCALE.startsWith('zh-hant')) ? 'zh-Hant'
    : LOCALE.startsWith('ko') ? 'ko'
    : LOCALE.startsWith('ru') ? 'ru'
    : LOCALE.startsWith('es') ? 'es'
    : LOCALE.startsWith('fr') ? 'fr'
    : LOCALE.startsWith('pt') ? 'pt'
    : LOCALE.startsWith('ar') ? 'ar'
    : 'zh-CN';

  const COPY = {
    'zh-CN': {
      lede: '纪念册不该只有一个人的声音。使用 Google 账号登录后，即可查看、发布、回复与点赞留言。',
      guest: '校友访客',
      signIn: '使用 Google 账号登录',
      signOut: '退出登录',
      signedInAs: '已登录：',
      gateText: '登录后即可查看全部留言，并写下那年的话。',
      openInBrowser: '在新窗口打开以完成登录',
      replyLabel: '回复',
      editLabel: '编辑',
      deleteLabel: '删除',
      saveLabel: '保存',
      cancelLabel: '取消',
      postLabel: '发布',
      replyAtPrefix: '回复 @',
      replyPlaceholderPrefix: '回复 @',
      nickPlaceholder: '可选，默认使用 Google 昵称',
      ownLikeHint: '不能给自己的留言点赞',
      posted: '<b>留言已发布。</b>感谢留下那年的记忆。',
      replied: '<b>回复已发布。</b>',
      updated: '<b>留言已更新。</b>',
      deleted: '<b>留言已删除。</b>',
      deleteConfirm: '确认删除这条留言？',
      postFail: '操作失败：',
      loadFail: '暂时无法读取留言，请稍后刷新重试。',
      count: (n) => `${n} / ${MAX_CONTENT}`,
      empty: '还没有留言，来做第一个吧。',
      signingIn: '正在打开登录窗口……',
    },
    en: {
      lede: 'A memorial book deserves more than one voice. Sign in with Google to read, post, reply, and upvote messages.',
      guest: 'Alumni Visitor',
      signIn: 'Sign in with Google',
      signOut: 'Sign out',
      signedInAs: 'Signed in as ',
      gateText: 'Sign in with Google to view all messages and leave your note.',
      openInBrowser: 'Open in Browser to Sign In',
      replyLabel: 'Reply',
      editLabel: 'Edit',
      deleteLabel: 'Delete',
      saveLabel: 'Save',
      cancelLabel: 'Cancel',
      postLabel: 'Post',
      replyAtPrefix: 'Reply @',
      replyPlaceholderPrefix: 'Reply to @',
      nickPlaceholder: 'Optional; defaults to Google name',
      ownLikeHint: 'You cannot upvote your own message',
      posted: '<b>Posted.</b> Thank you for sharing a memory.',
      replied: '<b>Reply posted.</b>',
      updated: '<b>Message updated.</b>',
      deleted: '<b>Message deleted.</b>',
      deleteConfirm: 'Delete this message?',
      postFail: 'Action failed: ',
      loadFail: 'Could not load messages. Please refresh and try again.',
      count: (n) => `${n} / ${MAX_CONTENT}`,
      empty: 'No messages yet. Be the first to leave a note.',
      signingIn: 'Opening Google sign-in…',
    },
    'zh-Hant': {
      lede: '紀念冊不該只有一個人的聲音。使用 Google 帳號登入後，即可查看、發布、回覆與按讚留言。',
      guest: '校友訪客',
      signIn: '使用 Google 帳號登入',
      signOut: '登出',
      signedInAs: '已登入：',
      gateText: '登入後即可查看全部留言，並寫下那年的話。',
      openInBrowser: '在新視窗開啟以完成登入',
      replyLabel: '回覆',
      editLabel: '編輯',
      deleteLabel: '刪除',
      saveLabel: '儲存',
      cancelLabel: '取消',
      postLabel: '發布',
      replyAtPrefix: '回覆 @',
      replyPlaceholderPrefix: '回覆 @',
      nickPlaceholder: '可選，預設使用 Google 暱稱',
      ownLikeHint: '無法替自己的留言按讚',
      posted: '<b>留言已發布。</b>感謝留下那年的記憶。',
      replied: '<b>回覆已發布。</b>',
      updated: '<b>留言已更新。</b>',
      deleted: '<b>留言已刪除。</b>',
      deleteConfirm: '確定刪除此留言？',
      postFail: '操作失敗：',
      loadFail: '暫時無法讀取留言，請重新整理再試。',
      count: (n) => `${n} / ${MAX_CONTENT}`,
      empty: '還沒有留言，來做第一個吧。',
      signingIn: '正在開啟登入視窗……',
    },
    ja: {
      lede: '記念誌は一人の声だけではなく、みんなの声で紡がれます。Google でログインすると、閲覧・投稿・返信・いいねができます。',
      guest: '卒業生ゲスト',
      signIn: 'Google でログイン',
      signOut: 'ログアウト',
      signedInAs: 'ログイン中：',
      gateText: 'Google でログインして、すべてのメッセージをご覧いただき、ひとこと残してください。',
      openInBrowser: 'ブラウザで開いてログイン',
      replyLabel: '返信',
      editLabel: '編集',
      deleteLabel: '削除',
      saveLabel: '保存',
      cancelLabel: 'キャンセル',
      postLabel: '送信',
      replyAtPrefix: '返信 @',
      replyPlaceholderPrefix: '返信先 @',
      nickPlaceholder: '任意（未入力なら Google 名）',
      ownLikeHint: '自分のメッセージにはいいねできません',
      posted: '<b>投稿しました。</b>思い出をありがとうございます。',
      replied: '<b>返信を投稿しました。</b>',
      updated: '<b>更新しました。</b>',
      deleted: '<b>削除しました。</b>',
      deleteConfirm: 'このメッセージを削除しますか？',
      postFail: '失敗しました：',
      loadFail: 'メッセージを読み込めませんでした。再読み込みしてください。',
      count: (n) => `${n} / ${MAX_CONTENT}`,
      empty: 'まだメッセージはありません。最初のひとことをどうぞ。',
      signingIn: 'ログイン画面を開いています…',
    },
    ko: {
      lede: '기념첩에는 모두의 목소리가 담겨야 합니다. Google 계정으로 로그인하면 방명록 열람·작성·답글·공감이 가능합니다.',
      guest: '동문 방문객',
      signIn: 'Google로 로그인',
      signOut: '로그아웃',
      signedInAs: '로그인됨: ',
      gateText: '로그인하여 모든 메시지를 보고 추억을 남겨 보세요.',
      openInBrowser: '브라우저에서 열어 로그인',
      replyLabel: '답글',
      editLabel: '수정',
      deleteLabel: '삭제',
      saveLabel: '저장',
      cancelLabel: '취소',
      postLabel: '게시',
      replyAtPrefix: '답글 @',
      replyPlaceholderPrefix: '답글 대상 @',
      nickPlaceholder: '선택 사항(기본값 Google 이름)',
      ownLikeHint: '본인 글에는 공감할 수 없습니다',
      posted: '<b>게시되었습니다.</b> 추억을 남겨 주셔서 감사합니다.',
      replied: '<b>답글이 게시되었습니다.</b>',
      updated: '<b>수정되었습니다.</b>',
      deleted: '<b>삭제되었습니다.</b>',
      deleteConfirm: '이 메시지를 삭제하시겠습니까?',
      postFail: '실패: ',
      loadFail: '메시지를 불러오지 못했습니다. 새로고침해 주세요.',
      count: (n) => `${n} / ${MAX_CONTENT}`,
      empty: '아직 메시지가 없습니다. 첫 번째 글을 남겨 보세요.',
      signingIn: '로그인 창을 여는 중…',
    },
  };
  const T = COPY[LANG] || COPY.en;

  const AVATAR_GRADS = [
    'linear-gradient(135deg,#D97757,#B05633)',
    'linear-gradient(135deg,#5B8A72,#3D6A54)',
    'linear-gradient(135deg,#6B8AB3,#4A6A94)',
    'linear-gradient(135deg,#C9A227,#A07E18)',
    'linear-gradient(135deg,#B37A9E,#8F5A7E)',
    'linear-gradient(135deg,#7A9EB3,#55778E)',
    'linear-gradient(135deg,#D98A6B,#B0563F)',
    'linear-gradient(135deg,#94A86B,#6E7E4A)',
  ];

  const THUMB_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/></svg>';

  function hash(s) {
    let h = 0;
    for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h;
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[c]));
  }

  function clipCodePoints(str, max) {
    return Array.from(String(str || '').trim()).slice(0, max).join('');
  }

  function firstChar(str) {
    const ch = Array.from(String(str || '').trim())[0];
    return ch ? ch.toUpperCase() : Array.from(T.guest)[0] || 'V';
  }

  function formatErrorInfo(error, operationType, path) {
    const u = auth.currentUser;
    const errInfo = {
      error: error instanceof Error ? error.message : String(error),
      operationType,
      path,
      authInfo: {
        userId: u ? u.uid : null,
        email: u ? u.email : null,
        emailVerified: u ? u.emailVerified : null,
        isAnonymous: u ? u.isAnonymous : null,
        tenantId: u ? u.tenantId : null,
        providerInfo: u
          ? (u.providerData || []).map((p) => ({ providerId: p.providerId, email: p.email }))
          : [],
      },
    };
    console.error('Guestbook Error: ', JSON.stringify(errInfo));
    return errInfo;
  }

  function toMillis(ts) {
    if (!ts) return Date.now();
    if (typeof ts.toMillis === 'function') return ts.toMillis();
    if (typeof ts.seconds === 'number') return ts.seconds * 1000;
    return Date.now();
  }

  function fmtTime(ts) {
    const d = new Date(toMillis(ts));
    const pad = (n) => String(n).padStart(2, '0');
    const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    if (LANG === 'ko') return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${time}`;
    if (LANG === 'zh-CN' || LANG === 'zh-Hant' || LANG === 'ja') {
      return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${time}`;
    }
    return d.toLocaleString(LOCALE || 'en', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }

  const section = document.getElementById('wall');
  if (!section) return;

  // Hide legacy server-only admin link and update guestbook intro copy cleanly on the Cloud Run view.
  const wallAdmin = document.getElementById('wallAdmin');
  if (wallAdmin) wallAdmin.hidden = true;
  const lede = section.querySelector('.sec-lede');
  if (lede) lede.textContent = T.lede;

  const myAvatar = document.getElementById('myAvatar');
  const fileInput = document.getElementById('cmtAvatarInput');
  const nickInput = document.getElementById('cmtNick');
  const ta = document.getElementById('cmtInput');
  const countEl = document.getElementById('cmtCount');
  const submitBtn = document.getElementById('cmtSubmit');
  const notice = document.getElementById('cmtNotice');
  const listHeadTotal = document.getElementById('cmtTotal');
  const loadingEl = document.getElementById('cmtLoading');
  const listWrap = document.getElementById('cmtList');
  const emptyEl = document.getElementById('cmtEmpty');
  const commentsCard = section.querySelector('.bili-comments');

  if (fileInput) fileInput.disabled = true;
  if (myAvatar) {
    myAvatar.removeAttribute('title');
    myAvatar.style.cursor = 'default';
    myAvatar.style.pointerEvents = 'none';
  }
  if (nickInput) {
    nickInput.maxLength = MAX_NAME;
    nickInput.placeholder = T.nickPlaceholder;
  }

  // Inline auth bar styled to match NC15 paper/terracotta palette.
  const authBar = document.createElement('div');
  authBar.style.cssText =
    'display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:10px 14px;margin-bottom:16px;border:1px solid var(--line,#DDD8CC);border-radius:8px;background:rgba(255,255,255,0.6);font-size:13px;color:var(--muted,#6E6A63);';
  const authStatus = document.createElement('span');
  const authActions = document.createElement('span');
  authActions.style.cssText = 'display:inline-flex;flex-wrap:wrap;align-items:center;gap:10px;';
  const authBtn = document.createElement('button');
  authBtn.type = 'button';
  authBtn.style.cssText =
    'min-height:36px;padding:0 14px;border-radius:6px;border:1px solid var(--terra-deep,#B05633);background:var(--terra-deep,#B05633);color:#FAF9F5;font:inherit;font-size:13px;font-weight:600;cursor:pointer;';
  authActions.appendChild(authBtn);
  authBar.appendChild(authStatus);
  authBar.appendChild(authActions);
  if (commentsCard) commentsCard.insertBefore(authBar, commentsCard.firstChild);

  const openBrowserLink = document.createElement('a');
  openBrowserLink.href = STANDALONE_URL.toString();
  openBrowserLink.target = '_blank';
  openBrowserLink.rel = 'noopener noreferrer';
  openBrowserLink.textContent = T.openInBrowser;
  openBrowserLink.style.cssText =
    'color:var(--terra-ink,#9A4526);font-weight:600;text-decoration:underline;';
  openBrowserLink.hidden = window.self === window.top;
  authActions.appendChild(openBrowserLink);

  function showNotice(html) {
    if (!notice) return;
    notice.innerHTML = html;
    notice.hidden = false;
  }

  function showPopupFallback() {
    openBrowserLink.hidden = false;
  }

  function effectiveAuthorName(user) {
    const typed = nickInput ? clipCodePoints(nickInput.value, MAX_NAME) : '';
    if (typed) return typed;
    const gName = user ? clipCodePoints(user.displayName, MAX_NAME) : '';
    return gName || clipCodePoints(T.guest, MAX_NAME) || 'Visitor';
  }

  function syncMyAvatar(user) {
    if (!myAvatar) return;
    const name = effectiveAuthorName(user);
    myAvatar.textContent = firstChar(name);
    myAvatar.style.background = AVATAR_GRADS[hash(name) % AVATAR_GRADS.length];
  }

  function avatarEl(name) {
    const d = document.createElement('div');
    d.className = 'bili-avatar';
    d.textContent = firstChar(name);
    d.style.background = AVATAR_GRADS[hash(name || 'V') % AVATAR_GRADS.length];
    return d;
  }

  let currentUser = null;
  let unsubscribe = null;
  let cachedMessages = [];
  let submitting = false;

  function isAdminUser(user) {
    return Boolean(user && user.email === ADMIN_EMAIL && user.emailVerified === true);
  }

  function updateAuthUI(user) {
    if (user) {
      const label = clipCodePoints(user.displayName || user.email || T.guest, MAX_NAME);
      authStatus.textContent = `${T.signedInAs}${label}`;
      authBtn.textContent = T.signOut;
      if (nickInput && !nickInput.value && user.displayName) {
        nickInput.value = clipCodePoints(user.displayName, MAX_NAME);
      }
      if (window.self === window.top) openBrowserLink.hidden = true;
    } else {
      authStatus.textContent = T.gateText;
      authBtn.textContent = T.signIn;
      if (loadingEl) {
        loadingEl.hidden = false;
        loadingEl.style.cursor = 'default';
        loadingEl.textContent = T.gateText;
      }
      if (listWrap) listWrap.innerHTML = '';
      if (emptyEl) emptyEl.hidden = true;
      if (listHeadTotal) listHeadTotal.textContent = '0';
    }
    syncMyAvatar(user);
  }

  async function ensureSignedIn() {
    if (auth.currentUser) return auth.currentUser;
    if (window.self !== window.top) showPopupFallback();
    showNotice(esc(T.signingIn));
    try {
      const cred = await signInWithPopup(auth, provider);
      if (notice) notice.hidden = true;
      return cred.user;
    } catch (err) {
      const code = err && err.code ? String(err.code) : '';
      if (
        code === 'auth/popup-blocked'
        || code === 'auth/popup-closed-by-user'
        || code === 'auth/cancelled-popup-request'
        || code === 'auth/unauthorized-domain'
      ) {
        showPopupFallback();
      }
      showNotice(`${esc(T.postFail)}${esc(code || (err && err.message) || '')}`);
      throw err;
    }
  }

  authBtn.addEventListener('click', async () => {
    if (auth.currentUser) {
      await signOut(auth);
      return;
    }
    try {
      await ensureSignedIn();
    } catch {
      // Notice already displayed.
    }
  });

  if (nickInput) {
    nickInput.addEventListener('input', () => syncMyAvatar(currentUser));
  }
  if (ta && countEl) {
    ta.addEventListener('input', () => {
      countEl.textContent = T.count(ta.value.length);
    });
  }

  function buildThreads(items) {
    const roots = [];
    const repliesByRoot = {};
    const sorted = items.slice().sort((a, b) => toMillis(a.createdAt) - toMillis(b.createdAt));
    for (const item of sorted) {
      if (!item.rootId) {
        roots.push(item);
      } else {
        (repliesByRoot[item.rootId] = repliesByRoot[item.rootId] || []).push(item);
      }
    }
    roots.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
    return { roots, repliesByRoot };
  }

  function toggleReplyEditor(cm, anchorBar) {
    const exist = anchorBar.parentNode.querySelector('.bili-reply-editor');
    if (exist) {
      exist.remove();
      return;
    }
    const ed = document.createElement('div');
    ed.className = 'bili-reply-editor bili-reply-editor-active';
    const rta = document.createElement('textarea');
    rta.rows = 2;
    rta.maxLength = MAX_CONTENT;
    rta.placeholder = `${T.replyPlaceholderPrefix}${cm.authorName}：`;
    const foot = document.createElement('div');
    foot.className = 'bili-reply-foot';
    const cnt = document.createElement('span');
    cnt.className = 'bili-reply-cnt';
    cnt.textContent = T.count(0);
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'bili-reply-cancel';
    cancel.textContent = T.cancelLabel;
    const post = document.createElement('button');
    post.type = 'button';
    post.className = 'bili-reply-submit';
    post.textContent = T.postLabel;
    foot.appendChild(cnt);
    foot.appendChild(cancel);
    foot.appendChild(post);
    ed.appendChild(rta);
    ed.appendChild(foot);
    rta.addEventListener('input', () => {
      cnt.textContent = T.count(rta.value.length);
    });
    cancel.addEventListener('click', () => ed.remove());
    post.addEventListener('click', async () => {
      const content = clipCodePoints(rta.value, MAX_CONTENT);
      if (!content) {
        rta.focus();
        return;
      }
      post.disabled = true;
      try {
        const user = await ensureSignedIn();
        const authorName = effectiveAuthorName(user);
        const payload = {
          ownerId: user.uid,
          authorName,
          authorInitial: firstChar(authorName),
          content,
          replyToId: cm.id,
          rootId: cm.rootId || cm.id,
          replyToName: clipCodePoints(cm.authorName, MAX_NAME),
          isPublic: true,
          likedBy: [],
          likesCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await addDoc(collection(db, COLLECTION), payload);
        ed.remove();
        showNotice(T.replied);
      } catch (err) {
        post.disabled = false;
        const info = formatErrorInfo(err, 'create', COLLECTION);
        showNotice(`${esc(T.postFail)}${esc(info.error)}`);
      }
    });
    anchorBar.insertAdjacentElement('afterend', ed);
    rta.focus();
  }

  function toggleEditEditor(cm, anchorBar) {
    const exist = anchorBar.parentNode.querySelector('.bili-edit-editor');
    if (exist) {
      exist.remove();
      return;
    }
    const ed = document.createElement('div');
    ed.className = 'bili-reply-editor bili-edit-editor';
    const eta = document.createElement('textarea');
    eta.rows = 2;
    eta.maxLength = MAX_CONTENT;
    eta.value = cm.content;
    const foot = document.createElement('div');
    foot.className = 'bili-reply-foot';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'bili-reply-cancel';
    cancel.textContent = T.cancelLabel;
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'bili-reply-submit';
    save.textContent = T.saveLabel;
    foot.appendChild(cancel);
    foot.appendChild(save);
    ed.appendChild(eta);
    ed.appendChild(foot);
    cancel.addEventListener('click', () => ed.remove());
    save.addEventListener('click', async () => {
      const content = clipCodePoints(eta.value, MAX_CONTENT);
      if (!content) {
        eta.focus();
        return;
      }
      save.disabled = true;
      const authorName = effectiveAuthorName(currentUser);
      const docPath = `${COLLECTION}/${cm.id}`;
      try {
        await updateDoc(doc(db, COLLECTION, cm.id), {
          authorName,
          authorInitial: firstChar(authorName),
          content,
          updatedAt: serverTimestamp(),
        });
        ed.remove();
        showNotice(T.updated);
      } catch (err) {
        save.disabled = false;
        const info = formatErrorInfo(err, 'update', docPath);
        showNotice(`${esc(T.postFail)}${esc(info.error)}`);
      }
    });
    anchorBar.insertAdjacentElement('afterend', ed);
    eta.focus();
  }

  function actionsRow(cm) {
    const bar = document.createElement('div');
    bar.className = 'bili-actions';
    const uid = currentUser ? currentUser.uid : '';
    const likedBy = Array.isArray(cm.likedBy) ? cm.likedBy : [];
    const hasLiked = Boolean(uid && likedBy.includes(uid));
    const isOwn = Boolean(uid && cm.ownerId === uid);

    const like = document.createElement('button');
    like.type = 'button';
    like.className = 'bili-like' + (hasLiked ? ' voted' : '');
    like.setAttribute('aria-pressed', hasLiked ? 'true' : 'false');
    if (isOwn) like.title = T.ownLikeHint;
    like.innerHTML = `${THUMB_SVG}<span>${cm.likesCount || 0}</span>`;
    like.addEventListener('click', async () => {
      if (isOwn) {
        showNotice(esc(T.ownLikeHint));
        return;
      }
      if (!hasLiked && likedBy.length >= MAX_LIKES) return;
      if (like.dataset.busy) return;
      like.dataset.busy = '1';
      like.classList.add('voting');
      const docPath = `${COLLECTION}/${cm.id}`;
      try {
        const user = await ensureSignedIn();
        const currentlyLiked = likedBy.includes(user.uid);
        await updateDoc(doc(db, COLLECTION, cm.id), {
          likedBy: currentlyLiked ? arrayRemove(user.uid) : arrayUnion(user.uid),
          likesCount: currentlyLiked ? Math.max(0, (cm.likesCount || 1) - 1) : (cm.likesCount || 0) + 1,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        const info = formatErrorInfo(err, 'update', docPath);
        showNotice(`${esc(T.postFail)}${esc(info.error)}`);
      } finally {
        delete like.dataset.busy;
        like.classList.remove('voting');
      }
    });
    bar.appendChild(like);

    const rep = document.createElement('button');
    rep.type = 'button';
    rep.className = 'bili-reply-btn';
    rep.textContent = T.replyLabel;
    rep.addEventListener('click', () => toggleReplyEditor(cm, bar));
    bar.appendChild(rep);

    if (isOwn) {
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'bili-reply-btn';
      edit.textContent = T.editLabel;
      edit.addEventListener('click', () => toggleEditEditor(cm, bar));
      bar.appendChild(edit);
    }

    if (isOwn || isAdminUser(currentUser)) {
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'bili-reply-btn';
      del.textContent = T.deleteLabel;
      del.addEventListener('click', async () => {
        if (!window.confirm(T.deleteConfirm)) return;
        const docPath = `${COLLECTION}/${cm.id}`;
        try {
          await deleteDoc(doc(db, COLLECTION, cm.id));
          showNotice(T.deleted);
        } catch (err) {
          const info = formatErrorInfo(err, 'delete', docPath);
          showNotice(`${esc(T.postFail)}${esc(info.error)}`);
        }
      });
      bar.appendChild(del);
    }

    return bar;
  }

  function renderItem(cm, isReply) {
    const row = document.createElement('div');
    row.className = isReply ? 'bili-item bili-reply' : 'bili-item';
    row.appendChild(avatarEl(cm.authorName));
    const col = document.createElement('div');
    col.className = 'bili-c';
    const head = document.createElement('div');
    head.className = 'bili-c-head';
    const nick = document.createElement('span');
    nick.className = 'bili-nick';
    nick.textContent = cm.authorName || T.guest;
    head.appendChild(nick);
    if (isReply && cm.replyToName) {
      const at = document.createElement('span');
      at.className = 'bili-reply-at';
      at.textContent = `${T.replyAtPrefix}${cm.replyToName}`;
      head.appendChild(at);
    }
    const time = document.createElement('span');
    time.className = 'bili-time';
    time.textContent = fmtTime(cm.createdAt);
    head.appendChild(time);
    col.appendChild(head);
    const body = document.createElement('div');
    body.className = 'bili-content';
    body.innerHTML = esc(cm.content).replace(/\n/g, '<br>');
    col.appendChild(body);
    col.appendChild(actionsRow(cm));
    row.appendChild(col);
    return { row, col };
  }

  function render(items) {
    if (!listWrap) return;
    listWrap.innerHTML = '';
    const { roots, repliesByRoot } = buildThreads(items);
    for (const root of roots) {
      const { row, col } = renderItem(root, false);
      const replies = repliesByRoot[root.id] || [];
      if (replies.length) {
        const repWrap = document.createElement('div');
        repWrap.className = 'bili-replies';
        for (const r of replies) {
          repWrap.appendChild(renderItem(r, true).row);
        }
        col.appendChild(repWrap);
      }
      listWrap.appendChild(row);
    }
    if (loadingEl) loadingEl.hidden = true;
    if (emptyEl) emptyEl.hidden = items.length > 0;
    if (listHeadTotal) listHeadTotal.textContent = String(items.length);
  }

  if (submitBtn && ta) {
    submitBtn.addEventListener('click', async () => {
      if (submitting) return;
      const content = clipCodePoints(ta.value, MAX_CONTENT);
      if (!content) {
        ta.focus();
        return;
      }
      submitting = true;
      submitBtn.disabled = true;
      try {
        const user = await ensureSignedIn();
        const authorName = effectiveAuthorName(user);
        await addDoc(collection(db, COLLECTION), {
          ownerId: user.uid,
          authorName,
          authorInitial: firstChar(authorName),
          content,
          replyToId: '',
          rootId: '',
          replyToName: '',
          isPublic: true,
          likedBy: [],
          likesCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        ta.value = '';
        if (countEl) countEl.textContent = T.count(0);
        showNotice(T.posted);
      } catch (err) {
        const info = formatErrorInfo(err, 'create', COLLECTION);
        showNotice(`${esc(T.postFail)}${esc(info.error)}`);
      } finally {
        submitting = false;
        submitBtn.disabled = false;
      }
    });
  }

  // Gate all Firestore listeners strictly inside onAuthStateChanged.
  onAuthStateChanged(auth, (user) => {
    currentUser = user;
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
    updateAuthUI(user);
    if (!user) return;
    const q = query(
      collection(db, COLLECTION),
      where('isPublic', '==', true),
      limit(100),
    );
    unsubscribe = onSnapshot(
      q,
      (snap) => {
        cachedMessages = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        render(cachedMessages);
      },
      (err) => {
        const info = formatErrorInfo(err, 'list', COLLECTION);
        if (loadingEl) {
          loadingEl.hidden = false;
          loadingEl.textContent = `${T.loadFail} (${info.error})`;
        }
      },
    );
  });
})();
