// Emarni — Firebase layer: Authentication + Realtime Database only.
// Strict architecture: no Cloud Storage, no Firestore, no external storage provider.
// Small images and short voice notes are compressed and stored as data records in the
// Realtime Database (mediaLibrary/*). WebRTC audio/video stays peer-to-peer; the database
// only carries signalling. See docs/MEDIA_MIGRATION.md.
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithCustomToken,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  updateProfile as updateAuthProfile
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
  getDatabase,
  ref,
  get,
  set,
  update,
  remove,
  push,
  onValue,
  onChildAdded,
  onChildChanged,
  onChildRemoved,
  onDisconnect,
  runTransaction,
  query,
  orderByChild,
  equalTo,
  limitToLast,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-database.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-functions.js";
import { friendlyError } from "./ui.js";

// Firebase project configuration. Public client config by design; never place a
// database secret or a user password in this file. Deploy database.rules.json after setup.
const firebaseConfig = {
  apiKey: "AIzaSyBbvQfpdM7-WzbYrn2WfygvPS2iRVaEMHY",
  authDomain: "emarni-chat.firebaseapp.com",
  databaseURL: "https://emarni-chat-default-rtdb.firebaseio.com/",
  projectId: "emarni-chat",
  messagingSenderId: "787575452024",
  appId: "1:787575452024:web:11fc477a865cb8b8b8588d",
  measurementId: "G-DVV3E0FHLV"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
export const db = getDatabase(app);
// Optional legacy backend callable (Emarni-ID sign-in). It is not a database; if the
// function is not deployed the app falls back to a clear message and email login keeps working.
const functions = getFunctions(app);

export const NOTICE_VERSION = 4;

// Re-exported so feature modules can talk to the database directly.
export {
  ref,
  get,
  set,
  update,
  remove,
  push,
  onValue,
  onChildAdded,
  onChildChanged,
  onChildRemoved,
  onDisconnect,
  query,
  orderByChild,
  equalTo,
  limitToLast,
  serverTimestamp
};

let currentUser = null;
let authHasResolved = false;
const authCallbacks = new Set();

onAuthStateChanged(auth, async user => {
  if (user?.isAnonymous) {
    await signOut(auth).catch(() => {});
    return;
  }
  currentUser = user || null;
  authHasResolved = true;
  for (const callback of authCallbacks) callback(currentUser);
});

export function watchAuth(callback) {
  authCallbacks.add(callback);
  if (authHasResolved) callback(currentUser);
  return () => authCallbacks.delete(callback);
}

export function getCurrentUser() {
  return currentUser;
}

function requireUser(message = "Sign in first.") {
  if (!currentUser) throw new Error(message);
  return currentUser;
}

// Turns a snapshot of children into an array of { id, ...fields }.
const listOf = snap => {
  const out = [];
  snap.forEach(child => {
    out.push({ id: child.key, ...child.val() });
  });
  return out;
};
const byTime = (a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0);

// ---------- Accounts ----------
export async function registerAccount({ email, password, displayName }) {
  if (typeof localStorage !== "undefined") {
    localStorage.setItem("emarni-pending-signup-name", displayName.trim().slice(0, 32));
  }
  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  await updateAuthProfile(credential.user, { displayName: displayName.trim().slice(0, 32) });
  await ensureUserProfile(credential.user, displayName);
  return credential.user;
}

export async function signInAccount(login, password) {
  const value = String(login || "").trim();
  let credential;
  if (value.includes("@")) {
    credential = await signInWithEmailAndPassword(auth, value, password);
  } else {
    // Optional legacy backend for Emarni-ID login. Non-essential: email login always works.
    try {
      const signInById = httpsCallable(functions, "signInWithEmarniId");
      const result = await signInById({ emarniId: value.toUpperCase(), password });
      credential = await signInWithCustomToken(auth, result.data.customToken);
    } catch {
      throw new Error("Emarni ID sign-in is unavailable on this deployment. Please sign in with your email address.");
    }
  }
  await ensureUserProfile(
    credential.user,
    (typeof localStorage !== "undefined" && localStorage.getItem("emarni-pending-signup-name")) ||
      credential.user.displayName ||
      ""
  );
  if (typeof localStorage !== "undefined") localStorage.removeItem("emarni-pending-signup-name");
  return credential.user;
}

export function signOutAccount() {
  return signOut(auth);
}

function makeEmarniId() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let result = "EM";
  for (let i = 0; i < 8; i += 1) result += chars[Math.floor(Math.random() * chars.length)];
  return result;
}

// Public copy of a profile, readable by every signed-in user (userDirectory).
export function publicOf(p) {
  return {
    uid: p.uid,
    emarniId: p.emarniId,
    displayName: p.displayName,
    bio: p.bio || "",
    status: p.status || "",
    photoURL: p.photoURL || "",
    avatarPos: p.avatarPos || { x: 0, y: 0, z: 1 },
    avatarShape: p.avatarShape || "circle",
    coverURL: p.coverURL || "",
    coverPos: p.coverPos || { x: 0, y: 0, z: 1 },
    accent: p.accent || "#ef4444",
    createdAt: p.createdAt || Date.now()
  };
}

export async function ensureUserProfile(user, preferredName = "") {
  if (!user) throw new Error("Sign in before opening a profile.");
  const profileRef = ref(db, `users/${user.uid}/profile`);
  const pendingName = typeof localStorage !== "undefined" ? localStorage.getItem("emarni-pending-signup-name") : "";
  const initialName = (pendingName || preferredName || user.displayName || user.email?.split("@")[0] || "Emarni user")
    .trim()
    .slice(0, 32);

  const transaction = await runTransaction(
    profileRef,
    current => {
      if (current) return current;
      return {
        uid: user.uid,
        emarniId: makeEmarniId(),
        displayName: initialName.length >= 2 ? initialName : "Emarni user",
        bio: "",
        status: "",
        photoURL: "",
        coverURL: "",
        avatarPos: { x: 0, y: 0, z: 1 },
        coverPos: { x: 0, y: 0, z: 1 },
        avatarShape: "circle",
        accent: "#ef4444",
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
    },
    { applyLocally: false }
  );

  if (!transaction.committed || !transaction.snapshot.exists()) {
    throw new Error("Could not initialise your profile.");
  }

  const profile = transaction.snapshot.val();
  const publicRef = ref(db, `userDirectory/${profile.emarniId}`);
  const publicSnapshot = await get(publicRef);
  if (!publicSnapshot.exists() || publicSnapshot.val()?.uid === user.uid) {
    await set(publicRef, publicOf(profile));
  }
  if (user.displayName !== profile.displayName) {
    await updateAuthProfile(user, { displayName: profile.displayName }).catch(() => {});
  }
  if (typeof localStorage !== "undefined") localStorage.removeItem("emarni-pending-signup-name");
  return profile;
}

// Saves changes to the private profile and mirrors the public fields to the directory.
export async function saveProfile(patch) {
  const user = requireUser();
  const profileRef = ref(db, `users/${user.uid}/profile`);
  const current = (await get(profileRef)).val();
  if (!current) throw new Error("Profile not found. Sign out and sign in again.");
  const next = { ...current, ...patch, updatedAt: Date.now() };
  await set(profileRef, next);
  await set(ref(db, `userDirectory/${next.emarniId}`), publicOf(next));
  if (next.displayName && user.displayName !== next.displayName) {
    await updateAuthProfile(user, { displayName: next.displayName }).catch(() => {});
  }
  return next;
}

export function syncAccount(user) {
  return set(ref(db, `userAccounts/${user.uid}`), { uid: user.uid, email: user.email || "", updatedAt: serverTimestamp() });
}

// ---------- Directory, friends and friend requests ----------
export function watchUserDirectory(callback, onError) {
  return onValue(ref(db, "userDirectory"), snapshot => callback(snapshot.val() || {}), err => onError?.(err));
}

export function watchFriendships(uid, callback, onError) {
  return onValue(ref(db, `friendships/${uid}`), snapshot => callback(snapshot.val() || {}), err => onError?.(err));
}

export function watchIncomingRequests(uid, callback, onError) {
  return onValue(ref(db, `friendRequests/${uid}`), snapshot => callback(snapshot.val() || {}), err => onError?.(err));
}

export async function sendFriendRequest(recipientUid, profile) {
  const user = requireUser("Sign in before sending friend requests.");
  if (!recipientUid || recipientUid === user.uid) throw new Error("You cannot send a friend request to yourself.");
  const existing = await get(ref(db, `friendships/${user.uid}/${recipientUid}`));
  if (existing.val()?.status === "accepted") throw new Error("You are already friends.");
  await set(ref(db, `friendRequests/${recipientUid}/${user.uid}`), {
    fromUid: user.uid,
    fromEmarniId: profile.emarniId,
    fromName: profile.displayName,
    status: "pending",
    createdAt: Date.now()
  });
  await set(ref(db, `sentRequests/${user.uid}/${recipientUid}`), { status: "pending", at: Date.now() });
}

export async function respondFriendRequest(requesterUid, accept) {
  const user = requireUser("Sign in before responding to requests.");
  const requestRef = ref(db, `friendRequests/${user.uid}/${requesterUid}`);
  const snapshot = await get(requestRef);
  if (!snapshot.exists() || snapshot.val()?.status !== "pending") {
    throw new Error("This friend request is no longer available.");
  }
  await update(requestRef, { status: accept ? "accepted" : "declined", respondedAt: Date.now() });
  if (accept) {
    const relationship = { status: "accepted", since: Date.now() };
    await update(ref(db), {
      [`friendships/${user.uid}/${requesterUid}`]: relationship,
      [`friendships/${requesterUid}/${user.uid}`]: relationship
    });
  }
}

// ---------- Direct messages ----------
// Room id = both user ids, sorted and joined with "__".
export async function openPrivateChat(otherUid) {
  const user = requireUser("Sign in before opening a chat.");
  if (!otherUid || otherUid === user.uid) throw new Error("Choose a friend to chat with.");
  const roomId = [user.uid, otherUid].sort().join("__");
  await set(ref(db, `privateRooms/${roomId}/members/${user.uid}`), true);
  return roomId;
}

const roomMessages = roomId => ref(db, `privateRooms/${roomId}/messages`);

export function watchMessages(chat, callback, onError) {
  const q = query(roomMessages(chat.id), orderByChild("createdAt"), limitToLast(100));
  return onValue(
    q,
    snap => callback(listOf(snap).sort(byTime)),
    err => onError?.(err)
  );
}

export async function sendMessage(chat, text, profile) {
  const user = requireUser("Sign in before sending a message.");
  const clean = String(text || "").trim();
  if (!clean) throw new Error("Write a message first.");
  if (clean.length > 1000) throw new Error("Messages can contain up to 1,000 characters.");
  await set(push(roomMessages(chat.id)), {
    uid: user.uid,
    senderName: String(profile?.displayName || "Emarni user").slice(0, 32),
    senderEmarniId: String(profile?.emarniId || ""),
    senderPhotoURL: String(profile?.photoURL || ""),
    text: clean,
    deleted: false,
    createdAt: serverTimestamp()
  });
}

// Delete: the sender removes their own message. A safety copy (admin-only) is kept for 30 days first.
export async function deleteMessage(chat, messageId) {
  const user = requireUser();
  const msgRef = ref(db, `privateRooms/${chat.id}/messages/${messageId}`);
  const snap = await get(msgRef);
  if (!snap.exists()) return { deleted: true };
  const m = snap.val();
  if (m.uid !== user.uid) throw new Error("You can delete only your own messages.");
  await set(ref(db, `moderationArchive/${messageId}`), {
    scope: "dm",
    roomId: chat.id,
    messageId,
    uid: m.uid,
    senderName: m.senderName || "",
    text: m.text || "",
    createdAt: Number(m.createdAt) || 0,
    deletedBy: user.uid,
    deletedAt: serverTimestamp()
  });
  await remove(msgRef);
  return { deleted: true };
}

export async function reportMessage(chat, messageId, reason) {
  const user = requireUser();
  const snap = await get(ref(db, `privateRooms/${chat.id}/messages/${messageId}`));
  if (!snap.exists()) throw new Error("This message no longer exists.");
  const msg = snap.val();
  if (msg.uid === user.uid) throw new Error("You cannot report your own message.");
  try {
    await set(ref(db, `reports/${messageId}_${user.uid}`), {
      type: "message",
      scope: "dm",
      roomId: chat.id,
      messageId,
      reportedUid: msg.uid,
      reporterUid: user.uid,
      messageText: msg.text,
      reason: String(reason || "").trim().slice(0, 200),
      status: "open",
      createdAt: serverTimestamp()
    });
  } catch (err) {
    if (/permission/i.test(err?.message || "")) {
      throw new Error("Could not send the report. You may have already reported this message.");
    }
    throw err;
  }
}

export async function reportUser(otherUid, reason) {
  const user = requireUser();
  try {
    await set(ref(db, `reports/user_${otherUid}_${user.uid}`), {
      type: "user",
      reportedUid: otherUid,
      reporterUid: user.uid,
      reason: String(reason || "").trim().slice(0, 200),
      status: "open",
      createdAt: serverTimestamp()
    });
  } catch (err) {
    if (/permission/i.test(err?.message || "")) {
      throw new Error("Could not send the report. You may have already reported this user.");
    }
    throw err;
  }
}

// ---------- Group chat ----------
// groups/{id}: metadata + members. groupMessages/{id}: messages. userGroups/{uid}/{id}: each member's index.
export async function createGroup({ name, color, memberUids }) {
  const user = requireUser();
  const cleanName = String(name || "").trim().slice(0, 40);
  if (cleanName.length < 2) throw new Error("Group name needs at least 2 characters.");
  const gid = push(ref(db, "groups")).key;
  const members = { [user.uid]: true };
  memberUids.forEach(uid => {
    if (uid && uid !== user.uid) members[uid] = true;
  });
  const joinedAt = Date.now();
  const groupColor = color || "#ef4444";
  await set(ref(db, `groups/${gid}`), {
    name: cleanName,
    color: groupColor,
    createdBy: user.uid,
    createdAt: joinedAt,
    members
  });
  const updates = {};
  Object.keys(members).forEach(uid => {
    updates[`userGroups/${uid}/${gid}`] = { name: cleanName, color: groupColor, joinedAt };
  });
  await update(ref(db), updates);
  return gid;
}

export function watchUserGroups(uid, callback, onError) {
  return onValue(ref(db, `userGroups/${uid}`), snap => callback(snap.val() || {}), err => onError?.(err));
}

export function watchGroup(gid, callback, onError) {
  return onValue(
    ref(db, `groups/${gid}`),
    snap => callback(snap.exists() ? { id: gid, ...snap.val() } : null),
    err => onError?.(err)
  );
}

export function watchGroupMessages(gid, callback, onError) {
  const q = query(ref(db, `groupMessages/${gid}`), orderByChild("createdAt"), limitToLast(100));
  return onValue(q, snap => callback(listOf(snap).sort(byTime)), err => onError?.(err));
}

export async function sendGroupMessage(gid, text, profile) {
  const user = requireUser("Sign in before sending a message.");
  const clean = String(text || "").trim();
  if (!clean) throw new Error("Write a message first.");
  if (clean.length > 1000) throw new Error("Messages can contain up to 1,000 characters.");
  await set(push(ref(db, `groupMessages/${gid}`)), {
    uid: user.uid,
    senderName: String(profile?.displayName || "Emarni user").slice(0, 32),
    text: clean,
    createdAt: serverTimestamp()
  });
}

export async function deleteGroupMessage(gid, msg) {
  const user = requireUser();
  if (msg.uid !== user.uid) throw new Error("You can delete only your own messages.");
  await set(ref(db, `moderationArchive/${msg.id}`), {
    scope: "group",
    roomId: gid,
    messageId: msg.id,
    uid: msg.uid,
    senderName: msg.senderName || "",
    text: msg.text || "",
    createdAt: Number(msg.createdAt) || 0,
    deletedBy: user.uid,
    deletedAt: serverTimestamp()
  });
  await remove(ref(db, `groupMessages/${gid}/${msg.id}`));
}

export async function reportGroupMessage(gid, msg, reason) {
  const user = requireUser();
  if (msg.uid === user.uid) throw new Error("You cannot report your own message.");
  try {
    await set(ref(db, `reports/g_${msg.id}_${user.uid}`), {
      type: "message",
      scope: "group",
      roomId: gid,
      messageId: msg.id,
      reportedUid: msg.uid,
      reporterUid: user.uid,
      messageText: msg.text || "",
      reason: String(reason || "").trim().slice(0, 200),
      status: "open",
      createdAt: serverTimestamp()
    });
  } catch (err) {
    if (/permission/i.test(err?.message || "")) {
      throw new Error("Could not send the report. You may have already reported this message.");
    }
    throw err;
  }
}

// Any current member can add friends. Step 1 adds the members, step 2 writes their index entries.
export async function addGroupMembers(gid, { name, color, uids }) {
  requireUser();
  const add = {};
  uids.forEach(uid => {
    add[uid] = true;
  });
  await update(ref(db, `groups/${gid}/members`), add);
  const joinedAt = Date.now();
  const updates = {};
  uids.forEach(uid => {
    updates[`userGroups/${uid}/${gid}`] = { name, color, joinedAt };
  });
  await update(ref(db), updates);
}

export async function leaveGroup(gid) {
  const user = requireUser();
  await remove(ref(db, `userGroups/${user.uid}/${gid}`));
  await remove(ref(db, `groups/${gid}/members/${user.uid}`));
}

// ---------- Feed: posts, likes, comments and replies ----------
export function watchPosts(callback, onError) {
  const q = query(ref(db, "posts"), orderByChild("createdAt"), limitToLast(40));
  return onValue(q, snap => callback(listOf(snap).sort(byTime).reverse()), err => onError?.(err));
}

export async function createPost({ text, mediaType, mediaURL, mediaPath, mediaId }) {
  const user = requireUser();
  const clean = String(text || "").trim().slice(0, 2000);
  if (!clean && !mediaURL) throw new Error("Write something or attach a photo or voice note.");
  const data = { uid: user.uid, mediaType: mediaURL ? mediaType : "none", createdAt: serverTimestamp() };
  if (clean) data.text = clean;
  if (mediaURL) {
    data.mediaURL = mediaURL;
    data.mediaPath = mediaPath || "";
    data.mediaId = mediaId || "";
  }
  await set(push(ref(db, "posts")), data);
}

export async function deletePost(post) {
  requireUser();
  await remove(ref(db, `posts/${post.id}`));
  await deleteFile(post.mediaPath);
}

export function setLike(postId, on) {
  const user = requireUser();
  return set(ref(db, `postLikes/${postId}/${user.uid}`), on ? true : null);
}

export async function addComment(postId, text, parentId = null) {
  const user = requireUser();
  const clean = String(text || "").trim();
  if (!clean) throw new Error("Write something first.");
  if (clean.length > 500) throw new Error("Comments can be up to 500 characters.");
  const base = ref(db, parentId ? `postComments/${postId}/${parentId}/replies` : `postComments/${postId}`);
  await set(push(base), { uid: user.uid, text: clean, createdAt: serverTimestamp() });
}

export function deleteComment(postId, parentId, commentId) {
  requireUser();
  const path = parentId
    ? `postComments/${postId}/${parentId}/replies/${commentId}`
    : `postComments/${postId}/${commentId}`;
  return remove(ref(db, path));
}

export async function reportPost(post, reason) {
  const user = requireUser();
  if (post.uid === user.uid) throw new Error("You cannot report your own post.");
  try {
    await set(ref(db, `reports/post_${post.id}_${user.uid}`), {
      type: "post",
      postId: post.id,
      reportedUid: post.uid,
      reporterUid: user.uid,
      reason: String(reason || "").trim().slice(0, 200),
      status: "open",
      createdAt: serverTimestamp()
    });
  } catch (err) {
    if (/permission/i.test(err?.message || "")) throw new Error("You have already reported this post.");
    throw err;
  }
}

// ---------- Pet adoption (free only) ----------
export function watchAdoptions(callback, onError) {
  const q = query(ref(db, "adoptions"), orderByChild("createdAt"), limitToLast(60));
  return onValue(q, snap => callback(listOf(snap).sort(byTime).reverse()), err => onError?.(err));
}

export async function createAdoption(data) {
  const user = requireUser();
  const id = push(ref(db, "adoptions")).key;
  await set(ref(db, `adoptions/${id}`), {
    uid: user.uid,
    name: data.name,
    species: data.species,
    breed: data.breed || "",
    age: data.age || "",
    gender: data.gender || "Unknown",
    location: data.location || "",
    description: data.description || "",
    photoURL: data.photoURL || "",
    photoPath: data.photoPath || "",
    photoId: data.photoId || "",
    status: "available",
    createdAt: serverTimestamp()
  });
  return id;
}

export function setAdoptionStatus(id, status) {
  requireUser();
  return update(ref(db, `adoptions/${id}`), { status });
}

export async function deleteAdoption(pet) {
  requireUser();
  await remove(ref(db, `adoptions/${pet.id}`));
  await deleteFile(pet.photoPath);
}

export function watchAdoptionRequests(petId, callback, onError) {
  return onValue(ref(db, `adoptionRequests/${petId}`), snap => callback(snap.val() || {}), err => onError?.(err));
}

export async function sendAdoptionRequest(petId, message, profile) {
  const user = requireUser();
  await set(ref(db, `adoptionRequests/${petId}/${user.uid}`), {
    uid: user.uid,
    name: String(profile.displayName || "Emarni user").slice(0, 32),
    message: String(message || "").trim().slice(0, 500),
    createdAt: serverTimestamp()
  });
}

export function removeAdoptionRequest(petId, uid) {
  requireUser();
  return remove(ref(db, `adoptionRequests/${petId}/${uid}`));
}

// ---------- Paid ads (admin approves; payment is never auto-verified) ----------
// adRequests/{uid}/{id}: the owner's request. ads/{id}: approved, public copy.
export function watchActiveAds(callback, onError) {
  return onValue(
    ref(db, "ads"),
    snap => {
      const now = Date.now();
      callback(listOf(snap).filter(ad => Number(ad.expiresAt) > now && ad.paused !== true && !ad.hidden).sort(byTime).reverse());
    },
    err => onError?.(err)
  );
}

export async function createAdRequest(d) {
  const user = requireUser();
  const aid = push(ref(db, `adRequests/${user.uid}`)).key;
  await set(ref(db, `adRequests/${user.uid}/${aid}`), {
    uid: user.uid,
    title: String(d.title).trim().slice(0, 80),
    body: String(d.body || "").trim().slice(0, 500),
    link: String(d.link || "").trim().slice(0, 300),
    category: d.category || "Other",
    days: Number(d.days),
    amount: Number(d.amount),
    payMethod: d.payMethod,
    txnId: String(d.txnId).trim().slice(0, 40),
    imageURL: d.imageURL || "",
    imagePath: d.imagePath || "",
    imageId: d.imageId || "",
    paymentVerified: false,
    status: "pending",
    createdAt: serverTimestamp()
  });
  return aid;
}

export function watchMyAdRequests(callback, onError) {
  const user = requireUser();
  return onValue(ref(db, `adRequests/${user.uid}`), snap => callback(listOf(snap).sort(byTime).reverse()), err => onError?.(err));
}

// Admin only: every request, flattened.
export function watchAllAdRequests(callback, onError) {
  return onValue(
    ref(db, "adRequests"),
    snap => {
      const out = [];
      snap.forEach(userSnap => {
        userSnap.forEach(adSnap => {
          out.push({ aid: adSnap.key, ...adSnap.val() });
        });
      });
      callback(out.sort(byTime).reverse());
    },
    err => onError?.(err)
  );
}

export async function decideAd(req, approve) {
  requireUser();
  const me = currentUser.uid;
  const updates = {};
  if (approve) {
    const now = Date.now();
    updates[`ads/${req.aid}`] = {
      uid: req.uid,
      title: req.title,
      body: req.body || "",
      link: req.link || "",
      category: req.category || "Other",
      imageURL: req.imageURL || "",
      imagePath: req.imagePath || "",
      days: req.days,
      paymentVerified: false,
      createdAt: now,
      approvedBy: me,
      approvedAt: serverTimestamp(),
      expiresAt: now + Number(req.days) * 86400000
    };
    updates[`adRequests/${req.uid}/${req.aid}/status`] = "active";
    updates[`adRequests/${req.uid}/${req.aid}/reviewedBy`] = me;
    updates[`adRequests/${req.uid}/${req.aid}/reviewedAt`] = serverTimestamp();
  } else {
    updates[`adRequests/${req.uid}/${req.aid}/status`] = "rejected";
    updates[`adRequests/${req.uid}/${req.aid}/reviewedBy`] = me;
    updates[`adRequests/${req.uid}/${req.aid}/reviewedAt`] = serverTimestamp();
  }
  await update(ref(db), updates);
  await logAdmin(approve ? "ad_approve" : "ad_reject", req.aid, { amount: Number(req.amount) || 0 });
}

export async function adminRejectAd(req, reason = "") {
  requireUser();
  await update(ref(db, `adRequests/${req.uid}/${req.aid}`), {
    status: "rejected",
    rejectReason: String(reason).slice(0, 300),
    reviewedBy: currentUser.uid,
    reviewedAt: serverTimestamp()
  });
  await logAdmin("ad_reject", req.aid, { reason });
}

// A payment may be marked verified only after a human checks the transaction. Never automatic.
export async function setAdPaymentVerified(aid, uid, verified) {
  requireUser();
  await update(ref(db), {
    [`ads/${aid}/paymentVerified`]: !!verified,
    [`adRequests/${uid}/${aid}/paymentVerified`]: !!verified,
    [`adRequests/${uid}/${aid}/verifiedBy`]: verified ? currentUser.uid : null,
    [`adRequests/${uid}/${aid}/verifiedAt`]: verified ? serverTimestamp() : null
  });
  await logAdmin("ad_payment_verify", aid, { verified: !!verified });
}

// ---------- Media: Realtime Database records only (no Cloud Storage) ----------
// Conservative limits chosen for RTDB write payloads. Images are compressed before saving;
// voice notes must be short; videos and binary files are rejected with a clear message.
export const MEDIA_LIMITS = {
  imageMaxSide: 1280,
  imageCapBytes: 230_000, // ~307 KB base64 string after encoding
  avatarMaxSide: 420,
  avatarCapBytes: 120_000,
  coverMaxSide: 1080,
  coverCapBytes: 200_000,
  audioMaxBytes: 140_000 // binary; ~187 KB base64
};

const readAsDataURL = file =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Could not read the selected file."));
    reader.readAsDataURL(file);
  });

async function compressImage(file, maxSide, capBytes) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    if (/heic|heif/i.test(`${file.type} ${file.name}`)) {
      throw new Error("This HEIC photo cannot be opened here. Send a JPG or PNG instead (iPhone: Settings > Camera > Formats > Most Compatible).");
    }
    throw new Error("This picture format is not supported here. Use a JPG or PNG.");
  }
  let scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  let quality = 0.82;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const pen = canvas.getContext("2d");
    pen.fillStyle = "#ffffff";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob) throw new Error("Could not prepare the picture.");
    if (blob.size <= capBytes || attempt === 4) {
      const dataUrl = await readAsDataURL(blob);
      bitmap.close?.();
      return { dataUrl, bytes: blob.size, width: canvas.width, height: canvas.height, mime: "image/jpeg" };
    }
    quality -= 0.16;
    if (quality < 0.34) {
      quality = 0.34;
      scale *= 0.78;
    }
  }
  bitmap.close?.();
  throw new Error("This photo is too large for the database even after compression. Choose a smaller photo.");
}

// Saves a small media record in mediaLibrary/<uid>/<key>. Returns a data URL for display.
// Legacy Cloud Storage URLs (http…) are left untouched and still displayed; they are never written or deleted here.
export async function saveMediaRecord({ file, kind, maxSide, capBytes, onProgress }) {
  const user = requireUser("Sign in before uploading.");
  if (!file) throw new Error("No file selected.");
  let record;
  if (kind === "image") {
    onProgress?.(0.25);
    const compressed = await compressImage(file, maxSide || MEDIA_LIMITS.imageMaxSide, capBytes || MEDIA_LIMITS.imageCapBytes);
    onProgress?.(0.7);
    record = {
      kind: "image",
      mime: compressed.mime,
      name: String(file.name || "photo.jpg").slice(0, 120),
      size: compressed.bytes,
      width: compressed.width,
      height: compressed.height,
      data: compressed.dataUrl
    };
  } else if (kind === "audio") {
    if (file.size > MEDIA_LIMITS.audioMaxBytes) {
      throw new Error("Voice note is too long for the database. Record about 30 seconds or less and try again.");
    }
    const dataUrl = await readAsDataURL(file);
    record = {
      kind: "audio",
      mime: file.type || "audio/webm",
      name: String(file.name || "voice.webm").slice(0, 120),
      size: file.size,
      data: dataUrl
    };
  } else {
    throw new Error("Videos and large files are not supported on this database-only plan. Use a photo or a short voice note.");
  }
  const key = push(ref(db, `mediaLibrary/${user.uid}`)).key;
  await set(ref(db, `mediaLibrary/${user.uid}/${key}`), {
    ...record,
    ownerUid: user.uid,
    createdAt: serverTimestamp()
  });
  onProgress?.(1);
  return { url: record.data, path: `mediaLibrary/${user.uid}/${key}`, id: key, size: record.size, kind: record.kind };
}

// Compatibility wrapper for older callers: uploadFile(folder, file, onProgress) -> { url, path }.
export async function uploadFile(folder, file, onProgress) {
  const kind = file.type?.startsWith("image/") ? "image" : file.type?.startsWith("audio/") ? "audio" : "unsupported";
  const res = await saveMediaRecord({ file, kind, onProgress });
  return { url: res.url, path: res.path, id: res.id };
}

// Removes a database media record when it belongs to this plan. Legacy Storage URLs and paths
// are deliberately left intact so existing user media records are never silently deleted.
export async function deleteFile(path) {
  if (!path) return;
  if (String(path).startsWith("mediaLibrary/")) {
    await remove(ref(db, path)).catch(() => {});
  }
}

// Reads a media record (admin media page). Data URLs are returned with the record.
export async function getMediaRecord(path) {
  const snap = await get(ref(db, path));
  return snap.exists() ? { path, ...snap.val() } : null;
}

export function watchMediaLibrary(callback, onError) {
  return onValue(ref(db, "mediaLibrary"), snap => {
    const out = [];
    snap?.forEach(userSnap => {
      userSnap.forEach(recSnap => out.push({ id: recSnap.key, ownerUid: userSnap.key, path: `mediaLibrary/${userSnap.key}/${recSnap.key}`, ...recSnap.val() }));
    });
    callback(out.sort((a, b) => Number(b.createdAt) - Number(a.createdAt)));
  }, err => onError?.(err));
}

// ---------- Presence (reliable online/last-seen over Realtime Database) ----------
export function establishPresence() {
  const user = requireUser();
  const online = ref(db, `presence/${user.uid}`);
  set(online, { online: true, lastSeen: serverTimestamp(), at: Date.now() }).catch(() => {});
  onDisconnect(online).set({ online: false, lastSeen: serverTimestamp(), at: Date.now() }).catch(() => {});
  return online;
}

export function heartbeatPresence() {
  const user = getCurrentUser();
  if (!user) return;
  set(ref(db, `presence/${user.uid}/lastSeen`), serverTimestamp()).catch(() => {});
}

export function watchPresence(callback, onError) {
  return onValue(ref(db, "presence"), snap => callback(snap.val() || {}), err => onError?.(err));
}

// ---------- Safety notice ----------
export async function needsNotice() {
  const user = requireUser();
  const snap = await get(ref(db, `noticeAcks/${user.uid}`));
  return snap.val()?.version !== NOTICE_VERSION;
}

export function acknowledgeNotice() {
  const user = requireUser();
  return set(ref(db, `noticeAcks/${user.uid}`), { version: NOTICE_VERSION, at: serverTimestamp() });
}

// ---------- Admin authentication ----------
// The only privileged email for this deployment. Privilege itself lives in the `admins/<uid>`
// allowlist or a custom claim; this email match is a second client-side gate, not the security boundary.
export const ADMIN_EMAIL = "infochat@emarni.com";

export const signInEmail = (email, password) => signInWithEmailAndPassword(auth, email.trim(), password);
export const sendResetEmail = email => sendPasswordResetEmail(auth, email);
export const roomIdFor = (a, b) => [a, b].sort().join("__");

// Returns "ok" | "no" | "email" (allowlisted but wrong email) | "rules" (rules not published).
export async function checkAdmin(user) {
  if (!user) return "no";
  let flag;
  try {
    const token = await user.getIdTokenResult();
    flag = token.claims.admin === true;
  } catch {
    flag = false;
  }
  if (!flag) {
    try {
      const snap = await get(ref(db, `admins/${user.uid}`));
      flag = snap.val() === true;
    } catch {
      return "rules";
    }
  }
  if (flag) return user.email === ADMIN_EMAIL ? "ok" : "email";
  try {
    await get(ref(db, "admins")); // readable only by an admin
    return user.email === ADMIN_EMAIL ? "ok" : "email";
  } catch {
    return "no";
  }
}

export const watchPath = (path, callback, onError) =>
  onValue(ref(db, path), snap => callback(snap.val() || {}), err => onError?.(err));

export const watchRoomArchive = (roomId, callback, onError) =>
  onValue(
    query(ref(db, "moderationArchive"), orderByChild("roomId"), equalTo(roomId)),
    snap => callback(snap.val() || {}),
    err => onError?.(err)
  );

export const resolveReport = id => set(ref(db, `reports/${id}/status`), "resolved");

export const purgeArchive = keys =>
  update(ref(db), Object.fromEntries(keys.map(k => [`moderationArchive/${k}`, null])));

// ---------- Admin audit trail ----------
export async function logAdmin(action, targetId = "", metadata = {}, ok = true) {
  const user = requireUser("Sign in as an admin first.");
  await push(ref(db, "adminAudit"), {
    adminUid: user.uid,
    adminEmail: user.email || "",
    action,
    targetId: targetId || null,
    metadata: metadata || {},
    status: ok ? "ok" : "failed",
    at: serverTimestamp()
  });
}

export function watchAdminAudit(callback, onError) {
  return onValue(
    ref(db, "adminAudit"),
    snap => callback(listOf(snap).sort((a, b) => Number(b.at || b.createdAt || 0) - Number(a.at || a.createdAt || 0))),
    err => onError?.(err)
  );
}

// Backwards-compatible conversation-inspection log (also recorded through the audit trail).
export const logAdminView = async roomId => {
  await logAdmin("view_conversation", roomId, {});
};

// ---------- Existing admin conversation helpers ----------
export const adminGetFriendships = uid => get(ref(db, `friendships/${uid}`)).then(snap => snap.val() || {});
export const adminGetUserGroups = uid => get(ref(db, `userGroups/${uid}`)).then(snap => snap.val() || {});
export const adminGetGroup = gid => get(ref(db, `groups/${gid}`)).then(snap => (snap.exists() ? snap.val() : null));

export function watchRoomMessagesFor(scope, id, callback, onError) {
  const path = scope === "group" ? `groupMessages/${id}` : `privateRooms/${id}/messages`;
  const q = query(ref(db, path), orderByChild("createdAt"), limitToLast(200));
  return onValue(q, snap => callback(listOf(snap).sort(byTime)), err => onError?.(err));
}

export function logAdminOpen(scope, id) {
  return logAdmin("view_conversation", id, { scope });
}

// ---------- Moderation: suspensions, restores and account data removal ----------
export function watchModeration(callback, onError) {
  return onValue(ref(db, "moderation"), snap => callback(snap.val() || {}), err => onError?.(err));
}

export async function setModerationState(uid, state, reason = "") {
  const me = requireUser("Sign in as an admin first.");
  if (state === "suspended") {
    await update(ref(db), {
      [`banned/${uid}`]: true,
      [`moderation/${uid}`]: { state: "suspended", reason: String(reason).slice(0, 300), by: me.uid, at: serverTimestamp(), restoredAt: null }
    });
    await logAdmin("user_suspend", uid, { reason });
  } else {
    await update(ref(db), {
      [`banned/${uid}`]: null,
      [`moderation/${uid}/state`]: "active",
      [`moderation/${uid}/reason`]: null,
      [`moderation/${uid}/restoredAt`]: serverTimestamp(),
      [`moderation/${uid}/restoredBy`]: me.uid
    });
    await logAdmin("user_restore", uid, {});
  }
}

// Removes the user's Realtime Database records. The Firebase Authentication account itself
// must be deleted from the Firebase Console (no Admin SDK in the browser); the account is
// banned in the meantime so it cannot sign in. Documented in docs/ADMIN_SETUP.md.
export async function adminDeleteUserData(uid) {
  requireUser("Sign in as an admin first.");
  const updates = {};
  updates[`users/${uid}`] = null;
  updates[`userAccounts/${uid}`] = null;
  updates[`presence/${uid}`] = null;
  updates[`moderation/${uid}`] = { state: "deleted", by: currentUser.uid, at: serverTimestamp() };
  updates[`banned/${uid}`] = true;
  const dir = await get(ref(db, "userDirectory"));
  dir.forEach(snap => {
    if (snap.val()?.uid === uid) updates[`userDirectory/${snap.key}`] = null;
  });
  await update(ref(db), updates);
  await logAdmin("user_delete_data", uid, {});
}

// ---------- Reports ----------
export function watchAllReports(callback, onError) {
  return onValue(ref(db, "reports"), snap => callback(listOf(snap).sort((a, b) => Number(b.createdAt) - Number(a.createdAt))), err => onError?.(err));
}

export async function setReportStatus(id, status, note = "") {
  requireUser();
  await update(ref(db, `reports/${id}`), {
    status,
    adminNote: String(note).slice(0, 500),
    reviewedBy: currentUser.uid,
    reviewedAt: serverTimestamp(),
    resolvedAt: status === "resolved" ? serverTimestamp() : null
  });
  await logAdmin("report_" + status, id, { note });
}

export async function addReportNote(id, note) {
  requireUser();
  const key = push(ref(db, `reports/${id}/notes`)).key;
  await set(ref(db, `reports/${id}/notes/${key}`), {
    by: currentUser.uid,
    text: String(note).slice(0, 500),
    at: serverTimestamp()
  });
}

// ---------- Groups admin ----------
export function watchAllGroups(callback, onError) {
  return onValue(ref(db, "groups"), snap => callback(listOf(snap).sort((a, b) => Number(b.createdAt) - Number(a.createdAt))), err => onError?.(err));
}

export async function adminSetGroupFlag(gid, patch) {
  requireUser();
  await update(ref(db, `groups/${gid}`), { ...patch, moderatedBy: currentUser.uid, moderatedAt: serverTimestamp() });
  await logAdmin("group_flag", gid, patch);
}

export async function adminDeleteGroup(gid) {
  requireUser();
  const up = {
    [`groups/${gid}`]: null,
    [`groupMessages/${gid}`]: null,
    [`groupReactions/${gid}`]: null
  };
  const index = await get(ref(db, "userGroups"));
  index.forEach(userSnap => {
    if (userSnap.hasChild(gid)) up[`userGroups/${userSnap.key}/${gid}`] = null;
  });
  await update(ref(db), up);
  await logAdmin("group_delete", gid, {});
}

// ---------- Posts admin ----------
export function watchAllPosts(callback, onError) {
  const q = query(ref(db, "posts"), limitToLast(300));
  return onValue(q, snap => callback(listOf(snap).sort((a, b) => Number(b.createdAt) - Number(a.createdAt))), err => onError?.(err));
}

export async function adminSetPostHidden(id, hidden, reason = "") {
  requireUser();
  await update(ref(db, `posts/${id}`), {
    hidden: !!hidden,
    hiddenAt: serverTimestamp(),
    hiddenReason: String(reason).slice(0, 300),
    hiddenBy: currentUser.uid
  });
  await logAdmin(hidden ? "post_hide" : "post_restore", id, { reason });
}

export async function adminDeletePost(id) {
  requireUser();
  const snap = await get(ref(db, `posts/${id}`));
  const post = snap.val() || {};
  await update(ref(db), {
    [`posts/${id}`]: null,
    [`postLikes/${id}`]: null,
    [`postComments/${id}`]: null
  });
  if (post.mediaPath && String(post.mediaPath).startsWith("mediaLibrary/")) await remove(ref(db, post.mediaPath)).catch(() => {});
  await logAdmin("post_delete", id, {});
}

export function watchAllComments(callback, onError) {
  return onValue(ref(db, "postComments"), snap => {
    const out = [];
    snap?.forEach(postSnap => {
      postSnap.forEach(cSnap => {
        out.push({ postId: postSnap.key, id: cSnap.key, parentId: null, ...cSnap.val() });
        const replies = cSnap.val()?.replies || {};
        Object.entries(replies).forEach(([rid, r]) => out.push({ postId: postSnap.key, id: rid, parentId: cSnap.key, ...r }));
      });
    });
    callback(out.sort((a, b) => Number(b.createdAt) - Number(a.createdAt)));
  }, err => onError?.(err));
}

// ---------- Ads admin (financial overview, human verification only) ----------
export function watchAllAds(callback, onError) {
  return onValue(ref(db, "ads"), snap => callback(listOf(snap).sort(byTime).reverse()), err => onError?.(err));
}

export function setAdPaused(id, paused) {
  requireUser();
  return update(ref(db, `ads/${id}`), { paused: Boolean(paused) });
}

export function extendAd(id, expiresAt, days) {
  requireUser();
  return update(ref(db, `ads/${id}`), { expiresAt: Number(expiresAt) + Number(days) * 86400000 });
}

export async function removeAd(id, uid) {
  requireUser();
  await update(ref(db), { [`ads/${id}`]: null, [`adRequests/${uid}/${id}/status`]: "removed" });
  await logAdmin("ad_remove", id, {});
}

// ---------- Adoption admin ----------
export function watchAllAdoptions(callback, onError) {
  return onValue(ref(db, "adoptions"), snap => callback(listOf(snap).sort((a, b) => Number(b.createdAt) - Number(a.createdAt))), err => onError?.(err));
}

export async function adminSetAdoptionFlag(id, patch) {
  requireUser();
  await update(ref(db, `adoptions/${id}`), { ...patch, moderatedBy: currentUser.uid, moderatedAt: serverTimestamp() });
  await logAdmin("adoption_flag", id, patch);
}

export async function adminDeleteAdoption(id) {
  requireUser();
  const snap = await get(ref(db, `adoptions/${id}`));
  const pet = snap.val() || {};
  await update(ref(db), { [`adoptions/${id}`]: null, [`adoptionRequests/${id}`]: null });
  if (pet.photoPath && String(pet.photoPath).startsWith("mediaLibrary/")) await remove(ref(db, pet.photoPath)).catch(() => {});
  await logAdmin("adoption_delete", id, {});
}

export function watchAllAdoptionRequests(callback, onError) {
  return onValue(ref(db, "adoptionRequests"), snap => {
    const out = [];
    snap?.forEach(petSnap => {
      petSnap.forEach(reqSnap => out.push({ petId: petSnap.key, id: reqSnap.key, ...reqSnap.val() }));
    });
    callback(out);
  }, err => onError?.(err));
}

// ---------- Calls: signalling metadata only; audio/video stays peer-to-peer ----------
export function watchCallRooms(callback, onError) {
  return onValue(ref(db, "callRooms"), snap => callback(listOf(snap)), err => onError?.(err));
}

export function watchCallHistory(callback, onError) {
  return onValue(ref(db, "callHistory"), snap =>
    callback(listOf(snap).sort((a, b) => Number(b.startedAt || 0) - Number(a.startedAt || 0))), err => onError?.(err));
}

// Written best-effort when a room closes. No audio or video payload is ever stored.
export async function recordCallHistory(rid, data) {
  try {
    await set(ref(db, `callHistory/${rid}`), { rid, ...data, recordedAt: serverTimestamp() });
  } catch { /* best effort */ }
}

export async function pruneStaleCallRooms(maxAgeMs = 24 * 3600 * 1000) {
  requireUser();
  const snap = await get(ref(db, "callRooms"));
  const up = {};
  let removed = 0;
  snap.forEach(c => {
    const v = c.val() || {};
    const started = Number(v.createdAt) || 0;
    const parts = Object.keys(v.participants || {}).length;
    if (parts === 0 && Date.now() - started > maxAgeMs) {
      up[`callRooms/${c.key}`] = null;
      removed += 1;
    }
  });
  if (removed) await update(ref(db), up);
  await logAdmin("calls_prune", "", { removed });
  return removed;
}

// ---------- Admin notifications ----------
export async function sendAdminNotification({ title, body, kind = "announcement", target = "all", toUid = null }) {
  const me = requireUser("Sign in as an admin first.");
  const nid = push(ref(db, "notifications")).key;
  const base = {
    title: String(title || "").trim().slice(0, 120),
    body: String(body || "").trim().slice(0, 500),
    kind,
    target,
    toUid: target === "single" ? toUid : null,
    createdBy: me.uid,
    createdAt: serverTimestamp(),
    recipients: 0
  };
  if (!base.title) throw new Error("Notification title is required.");
  await set(ref(db, `notifications/${nid}`), base);
  let sent = 0;
  if (target === "single" && toUid) {
    await set(ref(db, `userNotifications/${toUid}/${nid}`), { ...base, read: false });
    sent = 1;
  } else {
    const dir = (await get(ref(db, "userDirectory"))).val() || {};
    const batch = {};
    for (const p of Object.values(dir)) {
      if (!p?.uid) continue;
      batch[`userNotifications/${p.uid}/${nid}`] = { ...base, read: false };
      sent += 1;
      if (sent >= 800) break; // conservative client-side batch; raise with a server function later
    }
    await update(ref(db), batch);
  }
  await update(ref(db, `notifications/${nid}`), { recipients: sent });
  await logAdmin("notify_send", nid, { kind, target, recipients: sent });
  return { nid, recipients: sent };
}

export function watchAllNotifications(callback, onError) {
  return onValue(ref(db, "notifications"), snap => callback(listOf(snap).sort((a, b) => Number(b.createdAt) - Number(a.createdAt))), err => onError?.(err));
}

export function watchMyNotifications(uid, callback, onError) {
  return onValue(ref(db, `userNotifications/${uid}`), snap =>
    callback(listOf(snap).sort((a, b) => Number(b.createdAt) - Number(a.createdAt))), err => onError?.(err));
}

export async function markMyNotificationRead(nid) {
  const me = requireUser();
  await set(ref(db, `userNotifications/${me.uid}/${nid}/read`), true);
}

// ---------- Admin settings and theme enablement (server-backed, admin-only) ----------
export function watchAdminSettings(callback, onError) {
  return onValue(ref(db, "adminSettings"), snap => callback(snap.val() || {}), err => onError?.(err));
}

export async function saveAdminSettings(section, patch) {
  requireUser("Sign in as an admin first.");
  await update(ref(db, `adminSettings/${section}`), { ...patch, updatedAt: serverTimestamp(), updatedBy: currentUser.uid });
  await logAdmin("settings_save", section, Object.keys(patch));
}

export function watchAdminThemes(callback, onError) {
  return onValue(ref(db, "adminThemes"), snap => callback(snap.val() || {}), err => onError?.(err));
}

export async function saveAdminThemes(patch) {
  requireUser("Sign in as an admin first.");
  await update(ref(db, "adminThemes"), { ...patch, updatedAt: serverTimestamp(), updatedBy: currentUser.uid });
  await logAdmin("themes_save", "", Object.keys(patch));
}

// ---------- Database diagnostics (shallow reads only; never an open editor) ----------
export async function shallowKeys(path) {
  try {
    const snap = await get(ref(db, path));
    const out = [];
    snap?.forEach(child => out.push(child.key));
    return out;
  } catch {
    return null;
  }
}

// ---------- Health and media checks (RTDB only) ----------
export async function runHealthCheck() {
  const user = requireUser();
  const rows = [];
  const check = async (name, task, okText) => {
    try {
      await task();
      rows.push({ name, ok: true, message: okText });
    } catch (err) {
      rows.push({ name, ok: false, message: friendlyError(err) });
    }
  };
  await check("Database write", () => set(ref(db, `_health/${user.uid}`), { at: serverTimestamp() }), "Data can be saved.");
  await check("Database read", () => get(ref(db, `_health/${user.uid}`)), "Data can be read.");
  await check("Feed read", () => get(query(ref(db, "posts"), limitToLast(1))), "The feed can be loaded.");
  await check("Small photo record", async () => {
    const blob = await new Promise(resolve => {
      const canvas = document.createElement("canvas");
      canvas.width = 32; canvas.height = 32;
      canvas.getContext("2d").fillStyle = "#ef4444";
      canvas.fillRect(0, 0, 32, 32);
      canvas.toBlob(resolve, "image/jpeg", 0.7);
    });
    const file = new File([blob], "health.jpg", { type: "image/jpeg" });
    const saved = await saveMediaRecord({ file, kind: "image", maxSide: 64, capBytes: 20_000 });
    await remove(ref(db, saved.path));
  }, "A small photo can be saved to the database and removed.");
  return rows;
}

// Image checks run a real round trip. Video/audio are reported as unsupported on this plan.
export async function testMediaUpload(kind) {
  if (kind === "image") {
    const blob = await new Promise(resolve => {
      const canvas = document.createElement("canvas");
      canvas.width = 48; canvas.height = 48;
      canvas.getContext("2d").fillStyle = "#ef4444";
      canvas.fillRect(0, 0, 48, 48);
      canvas.toBlob(resolve, "image/jpeg", 0.75);
    });
    const file = new File([blob], "test-photo.jpg", { type: "image/jpeg" });
    const saved = await saveMediaRecord({ file, kind: "image", maxSide: 64, capBytes: 20_000 });
    await remove(ref(db, saved.path));
    return { name: "Photo record", ok: true, message: "Photos are compressed and stored in the Realtime Database." };
  }
  return {
    name: kind === "video" ? "Video" : "Voice note",
    ok: true,
    message:
      kind === "video"
        ? "Videos are not stored: the platform uses Realtime Database only. Share a photo or a short voice note instead."
        : "Short voice notes (about 30 seconds or less) are stored in the database. Longer recordings are not accepted."
  };
}

// ---------- v3/v4 compatibility: sent requests, my posts, chat files, reactions ----------
export function watchSentRequests(uid, callback, onError) {
  return onValue(ref(db, `sentRequests/${uid}`), snap => callback(snap.val() || {}), err => onError?.(err));
}

export async function cancelFriendRequest(uid) {
  const user = requireUser();
  await update(ref(db), {
    [`friendRequests/${uid}/${user.uid}`]: null,
    [`sentRequests/${user.uid}/${uid}`]: null
  });
}

export function watchUserPosts(uid, callback, onError) {
  const q = query(ref(db, "posts"), orderByChild("uid"), equalTo(uid));
  return onValue(q, snap => callback(listOf(snap).sort(byTime).reverse()), err => onError?.(err));
}

export async function sendChatMessage(chat, data, profile) {
  const user = requireUser("Sign in before sending a message.");
  const type = data.type || "text";
  const msg = {
    uid: user.uid,
    senderName: String(profile?.displayName || "Emarni user").slice(0, 32),
    type,
    createdAt: serverTimestamp()
  };
  if (type === "text") {
    const text = String(data.text || "").trim();
    if (!text) throw new Error("Write a message first.");
    if (text.length > 1000) throw new Error("Messages can contain up to 1,000 characters.");
    msg.text = text;
  } else {
    if (!data.fileURL) throw new Error("The attachment could not be saved. Try again.");
    msg.fileURL = data.fileURL;
    msg.filePath = data.filePath || "";
    msg.fileId = data.fileId || "";
    msg.fileName = String(data.fileName || "file").slice(0, 120);
    msg.fileSize = Number(data.fileSize) || 0;
    msg.fileType = String(data.fileType || "");
    const caption = String(data.text || "").trim().slice(0, 1000);
    if (caption) msg.text = caption;
  }
  if (data.replyTo?.id) {
    msg.replyTo = {
      id: String(data.replyTo.id),
      name: String(data.replyTo.name || "").slice(0, 32),
      text: String(data.replyTo.text || "").slice(0, 120)
    };
  }
  const path = chat.type === "dm" ? `privateRooms/${chat.id}/messages` : `groupMessages/${chat.id}`;
  await set(push(ref(db, path)), msg);
}

const reactionBase = chat => (chat.type === "dm" ? `privateRooms/${chat.id}/reactions` : `groupReactions/${chat.id}`);

export function watchReactions(chat, callback, onError) {
  return onValue(ref(db, reactionBase(chat)), snap => callback(snap.val() || {}), err => onError?.(err));
}

// kind is "heart", "check", "sparkle", or null to remove my reaction.
export function setReaction(chat, msgId, kind) {
  const user = requireUser();
  return set(ref(db, `${reactionBase(chat)}/${msgId}/${user.uid}`), kind || null);
}
