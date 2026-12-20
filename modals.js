/**
 * NovaChat Web — Interactive modals (Contacts, Requests, Groups, Channels, Moments,
 * Safety Number, Settings, Comments, Nova AI).
 */
import { el, clear, makeAvatarEl, safeImageSrc, MOMENT_GRADIENTS, showToast, openModal, closeModal, formatTime } from "./ui-helpers.js";
import { getSafetyNumber } from "./crypto.js";
import { renderQrCanvas } from "./qr.js";
import {
  APP_CONFIG,
  lookupUserByQuery,
  ensureDirectConversation,
  sendContactRequest,
  respondToContactRequest,
  createGroupConversation,
  joinGroupByInviteCode,
  leaveGroupConversation,
  createChannel,
  publishMoment,
  markMomentViewed,
  reactToMoment,
  voteMomentPoll,
  deleteMoment,
  subscribePostComments,
  addPostComment,
  saveUserProfileUpdates,
  logoutUser,
  compressImageToBase64,
  askNovaAiProxy
} from "./firebase-service.js";

export function openNewChatModal(ctx) {
  const { t, myProfile, myInviteCode, onOpenConversation } = ctx;
  const searchInput = el("input", {
    class: "input",
    type: "text",
    dir: "ltr",
    placeholder: t("lookupPlaceholder")
  });
  const resultBox = el("div", { style: { marginTop: "12px" } });

  const doSearch = async () => {
    const q = searchInput.value.trim();
    if (!q) return;
    clear(resultBox);
    resultBox.appendChild(el("div", { class: "info-box", text: t("loading") }));
    try {
      const found = await lookupUserByQuery(q);
      clear(resultBox);
      if (!found || found.userId === myProfile.userId) {
        resultBox.appendChild(el("div", { class: "info-box", text: t("userNotFound") }));
        return;
      }
      const card = el(
        "div",
        { class: "info-box", style: { display: "flex", alignItems: "center", gap: "12px" } },
        makeAvatarEl({ name: found.displayName, color: found.avatarColor, sizeClass: "sm" }),
        el("div", { style: { flex: "1", minWidth: "0" } },
          el("div", { style: { fontWeight: "700" }, text: found.displayName || "NovaChat User" }),
          el("div", { style: { fontSize: "12px", color: "var(--text-secondary)" }, text: found.userId.slice(0, 12) + "..." })
        )
      );
      const actions = el(
        "div",
        { style: { display: "flex", gap: "8px", marginTop: "8px" } },
        el("button", {
          class: "btn btn-primary",
          type: "button",
          style: { flex: "1" },
          text: t("startDirectChat"),
          onclick: async () => {
            try {
              const conv = await ensureDirectConversation(myProfile, found);
              closeModal();
              onOpenConversation(conv);
            } catch {
              showToast(t("errorGeneric"));
            }
          }
        }),
        el("button", {
          class: "btn btn-secondary",
          type: "button",
          style: { flex: "1" },
          text: t("sendContactRequest"),
          onclick: async () => {
            try {
              await sendContactRequest(myProfile, found);
              showToast(t("requestSent"));
              closeModal();
            } catch {
              showToast(t("errorGeneric"));
            }
          }
        })
      );
      resultBox.appendChild(card);
      resultBox.appendChild(actions);
    } catch {
      clear(resultBox);
      resultBox.appendChild(el("div", { class: "info-box", text: t("errorGeneric") }));
    }
  };

  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      doSearch();
    }
  });

  const codeBox = el(
    "div",
    { class: "info-box", style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" } },
    el("div", {},
      el("div", { style: { fontSize: "11.5px", color: "var(--text-secondary)" }, text: t("yourInviteCode") }),
      el("div", { style: { fontWeight: "700", fontSize: "16px", color: "var(--accent)" }, dir: "ltr", text: myInviteCode })
    ),
    el("button", {
      class: "btn btn-secondary",
      type: "button",
      style: { minHeight: "36px", padding: "0 12px" },
      text: t("copy"),
      onclick: async () => {
        await navigator.clipboard?.writeText(myInviteCode).catch(() => {});
        showToast(t("copied"));
      }
    })
  );

  const qrCanvas = el("canvas", { width: "160", height: "160", style: { width: "148px", height: "148px", display: "block", imageRendering: "pixelated" } });
  renderQrCanvas(myInviteCode, qrCanvas, 160);
  const inviteQrBox = el(
    "div",
    { style: { display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", marginBottom: "12px" } },
    el("div", { class: "qr-canvas-wrap", style: { padding: "8px", borderRadius: "12px" } }, qrCanvas),
    el("div", { style: { fontSize: "12px", color: "var(--text-secondary)" }, text: t("qrInviteLabel") })
  );

  openModal({
    title: t("addContactTitle"),
    bodyNodes: [
      codeBox,
      inviteQrBox,
      el("div", { class: "field" },
        el("label", { text: t("lookupPlaceholder") }),
        el("div", { style: { display: "flex", gap: "8px" } },
          searchInput,
          el("button", { class: "btn btn-primary", type: "button", text: t("searchUser"), onclick: doSearch })
        )
      ),
      resultBox
    ]
  });
}

export function openRequestsModal(ctx) {
  const { t, requests, myProfile, onOpenConversation } = ctx;
  const nodes = [];
  if (!requests.length) {
    nodes.push(el("div", { class: "info-box", text: t("noRequests") }));
  } else {
    for (const req of requests) {
      nodes.push(
        el(
          "div",
          { class: "info-box", style: { display: "flex", flexDirection: "column", gap: "8px" } },
          el("div", { style: { display: "flex", alignItems: "center", gap: "10px" } },
            makeAvatarEl({ name: req.fromUserName, photoBase64: req.fromUserPhotoBase64, sizeClass: "sm" }),
            el("div", {},
              el("div", { style: { fontWeight: "700" }, text: req.fromUserName || "User" }),
              el("div", { style: { fontSize: "12px", color: "var(--text-secondary)" }, dir: "ltr", text: req.fromUserCode || "" })
            )
          ),
          el("div", { style: { display: "flex", gap: "8px" } },
            el("button", {
              class: "btn btn-primary",
              type: "button",
              style: { flex: "1", minHeight: "38px" },
              text: t("accept"),
              onclick: async () => {
                await respondToContactRequest(req, myProfile, true);
                showToast(t("accept"));
                closeModal();
                onOpenConversation?.(null);
              }
            }),
            el("button", {
              class: "btn btn-danger",
              type: "button",
              style: { flex: "1", minHeight: "38px" },
              text: t("decline"),
              onclick: async () => {
                await respondToContactRequest(req, myProfile, false);
                closeModal();
              }
            })
          )
        )
      );
    }
  }
  openModal({ title: t("requests"), bodyNodes: nodes });
}

export function openNewGroupModal(ctx) {
  const { t, myProfile, conversations, onOpenConversation } = ctx;
  const titleInput = el("input", { class: "input", type: "text", maxlength: "80" });
  const descInput = el("input", { class: "input", type: "text", maxlength: "200" });
  const codeInput = el("input", { class: "input", type: "text", dir: "ltr", placeholder: "NCG-XXXXXXXX" });

  // Collect known direct contacts from existing conversations
  const contactMap = new Map();
  for (const c of conversations) {
    if (c.isGroup || c.isSelfChat) continue;
    for (const pid of c.participantIds || []) {
      if (pid === myProfile.userId) continue;
      if (!contactMap.has(pid)) {
        contactMap.set(pid, (c.participantNames || {})[pid] || "Member");
      }
    }
  }

  const selected = new Set();
  const listEl = el("div", { class: "member-checkbox-list" });
  for (const [uid, name] of contactMap.entries()) {
    const checkbox = el("input", {
      type: "checkbox",
      onchange: (e) => (e.target.checked ? selected.add(uid) : selected.delete(uid))
    });
    listEl.appendChild(
      el("label", { class: "member-checkbox" },
        checkbox,
        makeAvatarEl({ name, sizeClass: "sm" }),
        el("span", { text: name })
      )
    );
  }

  const createBtn = el("button", {
    class: "btn btn-primary",
    type: "button",
    text: t("create"),
    onclick: async () => {
      const title = titleInput.value.trim();
      if (!title) return;
      const members = Array.from(selected).map((uid) => ({ userId: uid, displayName: contactMap.get(uid) }));
      try {
        const conv = await createGroupConversation(myProfile, title, descInput.value.trim(), members);
        closeModal();
        onOpenConversation(conv);
      } catch {
        showToast(t("errorGeneric"));
      }
    }
  });

  const joinBtn = el("button", {
    class: "btn btn-secondary",
    type: "button",
    text: t("join"),
    onclick: async () => {
      const code = codeInput.value.trim();
      if (!code) return;
      try {
        const conv = await joinGroupByInviteCode(myProfile, code);
        closeModal();
        if (conv.requestedApproval) showToast(t("pending"));
        else onOpenConversation(conv);
      } catch {
        showToast(t("invalidGroupCode"));
      }
    }
  });

  openModal({
    title: t("newGroup"),
    bodyNodes: [
      el("div", { class: "field" }, el("label", { text: t("groupTitleLabel") }), titleInput),
      el("div", { class: "field" }, el("label", { text: t("groupDescLabel") }), descInput),
      contactMap.size > 0
        ? el("div", { class: "field" }, el("label", { text: t("selectMembers") }), listEl)
        : null,
      el("div", { class: "auth-divider", text: t("orContinue") }),
      el("div", { class: "field" },
        el("label", { text: t("groupInviteCodeLabel") }),
        el("div", { style: { display: "flex", gap: "8px" } }, codeInput, joinBtn)
      )
    ],
    footerNodes: [
      el("button", { class: "btn btn-secondary", type: "button", text: t("cancel"), onclick: closeModal }),
      createBtn
    ]
  });
}

export function openNewChannelModal(ctx) {
  const { t, lang, myProfile, onOpenChannel } = ctx;
  const isEn = lang === "en";
  const titleInput = el("input", { class: "input", type: "text", maxlength: "120" });
  const handleInput = el("input", { class: "input", type: "text", dir: "ltr", placeholder: "tech_news" });
  const descInput = el("textarea", { class: "textarea", maxlength: "500" });
  const categorySelect = el("select", { class: "select" },
    el("option", { value: "general", text: isEn ? "General" : "عامة" }),
    el("option", { value: "news", text: isEn ? "News" : "أخبار" }),
    el("option", { value: "tech", text: isEn ? "Tech" : "تقنية" }),
    el("option", { value: "education", text: isEn ? "Education" : "تعليم" }),
    el("option", { value: "sports", text: isEn ? "Sports" : "رياضة" }),
    el("option", { value: "entertainment", text: isEn ? "Entertainment" : "ترفيه" })
  );
  const pubCheckbox = el("input", { type: "checkbox", checked: true });

  openModal({
    title: t("newChannel"),
    bodyNodes: [
      el("div", { class: "field" }, el("label", { text: t("channelTitleLabel") }), titleInput),
      el("div", { class: "field" }, el("label", { text: t("channelHandleLabel") }), handleInput),
      el("div", { class: "field" }, el("label", { text: isEn ? "Category" : "التصنيف" }), categorySelect),
      el("div", { class: "field" }, el("label", { text: t("channelDescLabel") }), descInput),
      el("label", { style: { display: "flex", alignItems: "center", gap: "8px", fontSize: "13.5px", cursor: "pointer" } },
        pubCheckbox,
        el("span", { text: t("channelPublicLabel") })
      )
    ],
    footerNodes: [
      el("button", { class: "btn btn-secondary", type: "button", text: t("cancel"), onclick: closeModal }),
      el("button", {
        class: "btn btn-primary",
        type: "button",
        text: t("create"),
        onclick: async () => {
          const title = titleInput.value.trim();
          if (!title) return;
          try {
            const ch = await createChannel(myProfile, {
              title,
              handle: handleInput.value.trim(),
              description: descInput.value.trim(),
              isPublic: pubCheckbox.checked,
              category: categorySelect.value
            });
            closeModal();
            onOpenChannel(ch);
          } catch {
            showToast(t("errorGeneric"));
          }
        }
      })
    ]
  });
}

export function openCreateMomentModal(ctx) {
  const { t, myProfile, conversations } = ctx;
  const textInput = el("textarea", { class: "textarea", maxlength: "700", placeholder: t("momentTextPlaceholder") });
  const badgeInput = el("input", { class: "input", type: "text", maxlength: "60", placeholder: t("momentBadgePlaceholder") });
  const pollQInput = el("input", { class: "input", type: "text", maxlength: "160", placeholder: t("momentPollOptional") });
  const pollOptInput = el("input", { class: "input", type: "text", placeholder: t("momentPollOptionsPlaceholder") });
  const durSelect = el("select", { class: "select" },
    el("option", { value: "6", text: `6 ${t("momentHours")}` }),
    el("option", { value: "12", text: `12 ${t("momentHours")}` }),
    el("option", { value: "24", text: `24 ${t("momentHours")}`, selected: true }),
    el("option", { value: "48", text: `48 ${t("momentHours")}` })
  );
  let chosenImageBase64 = "";
  const imgInput = el("input", {
    class: "input",
    type: "file",
    accept: "image/*",
    onchange: async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        chosenImageBase64 = await compressImageToBase64(f, 960, 0.72);
      } catch {
        showToast(t("errorGeneric"));
      }
    }
  });

  // Collect audience UIDs from existing direct contacts
  const audienceIds = new Set(myProfile.contactIds || []);
  for (const c of conversations) {
    for (const pid of c.participantIds || []) audienceIds.add(pid);
  }

  openModal({
    title: t("newMoment"),
    bodyNodes: [
      el("div", { class: "field" }, textInput),
      el("div", { class: "field" }, badgeInput),
      el("div", { class: "field" }, el("label", { text: t("momentDuration") }), durSelect),
      el("div", { class: "field" }, el("label", { text: t("momentImageLabel") }), imgInput),
      el("div", { class: "field" }, pollQInput),
      el("div", { class: "field" }, pollOptInput)
    ],
    footerNodes: [
      el("button", { class: "btn btn-secondary", type: "button", text: t("cancel"), onclick: closeModal }),
      el("button", {
        class: "btn btn-primary",
        type: "button",
        text: t("momentPublish"),
        onclick: async () => {
          const text = textInput.value.trim();
          const pollQ = pollQInput.value.trim();
          const pollOpts = pollOptInput.value.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 4);
          if (!text && !chosenImageBase64 && !pollQ) return;
          try {
            await publishMoment(myProfile, {
              text,
              imageBase64: chosenImageBase64,
              activityBadge: badgeInput.value.trim(),
              durationHours: Number(durSelect.value),
              gradientIndex: Math.floor(Math.random() * MOMENT_GRADIENTS.length),
              pollQuestion: pollQ,
              pollOptions: pollOpts,
              audienceIds: Array.from(audienceIds)
            });
            closeModal();
          } catch {
            showToast(t("errorGeneric"));
          }
        }
      })
    ]
  });
}

export function openMomentViewerModal(ctx, moment) {
  const { t, myProfile } = ctx;
  markMomentViewed(moment, myProfile.userId);
  const bg = MOMENT_GRADIENTS[(moment.gradientIndex || 0) % MOMENT_GRADIENTS.length];
  const card = el("div", { class: "moment-viewer-card", style: { background: bg } });
  if (moment.activityBadge) card.appendChild(el("span", { class: "moment-badge-pill", text: moment.activityBadge }));
  const imgSrc = safeImageSrc(moment.imageBase64);
  if (imgSrc) card.appendChild(el("img", { src: imgSrc, alt: moment.authorName || "Moment" }));
  if (moment.text) card.appendChild(el("div", { style: { fontSize: "18px", fontWeight: "700", whiteSpace: "pre-wrap" }, text: moment.text }));

  if (moment.pollQuestion && Array.isArray(moment.pollOptions) && moment.pollOptions.length > 0) {
    const votes = moment.pollVotes || {};
    const total = Object.keys(votes).length;
    card.appendChild(el("div", { style: { fontWeight: "700", marginTop: "6px" }, text: moment.pollQuestion }));
    moment.pollOptions.forEach((opt, idx) => {
      const count = Object.values(votes).filter((v) => String(v) === String(idx)).length;
      const pct = total > 0 ? Math.round((count / total) * 100) : 0;
      const mine = String(votes[myProfile.userId]) === String(idx);
      card.appendChild(
        el("button", {
          class: "poll-option-btn",
          type: "button",
          style: mine ? { borderColor: "#00ffbf", background: "rgba(0,168,132,0.5)" } : {},
          onclick: async () => {
            await voteMomentPoll(moment, myProfile.userId, idx);
            showToast("✓");
            closeModal();
          }
        }, el("span", { text: opt }), el("span", { text: `${pct}%` }))
      );
    });
  }

  const reactRow = el("div", { style: { display: "flex", justifyContent: "center", gap: "8px", marginTop: "12px" } });
  for (const emoji of ["❤️", "🔥", "😂", "👏", "👍"]) {
    reactRow.appendChild(
      el("button", {
        class: "btn btn-secondary",
        type: "button",
        style: { minHeight: "38px", padding: "0 12px", fontSize: "18px" },
        text: emoji,
        onclick: async () => {
          await reactToMoment(moment, myProfile.userId, emoji);
          showToast(emoji);
        }
      })
    );
  }

  const isEn = ctx.lang === "en";
  const footer = [];
  const bodyNodes = [card, reactRow];

  if (moment.authorId === myProfile.userId) {
    const viewers = Array.isArray(moment.viewedByIds)
      ? moment.viewedByIds.filter((id) => id && id !== myProfile.userId)
      : [];
    const nameMap = {};
    for (const c of (ctx.conversations || [])) {
      for (const [k, v] of Object.entries(c.participantNames || {})) {
        if (k && v) nameMap[k] = v;
      }
    }
    const viewerBox = el("div", { class: "info-box hidden", style: { marginTop: "10px" } });
    if (!viewers.length) {
      viewerBox.textContent = isEn ? "No other viewers yet." : "لا يوجد مشاهدون آخرون بعد.";
    } else {
      viewerBox.appendChild(el("div", {
        style: { fontWeight: "700", fontSize: "12.5px", marginBottom: "6px", color: "var(--accent)" },
        text: isEn ? `Viewed by (${viewers.length})` : `شاهدها (${viewers.length})`
      }));
      for (const vid of viewers) {
        viewerBox.appendChild(el("div", {
          style: { fontSize: "13px", padding: "3px 0" },
          text: `• ${nameMap[vid] || vid.slice(0, 10)}`
        }));
      }
    }
    bodyNodes.push(viewerBox);
    footer.push(
      el("button", {
        class: "btn btn-secondary btn-xs",
        type: "button",
        text: `👁 ${viewers.length}`,
        onclick: () => viewerBox.classList.toggle("hidden")
      })
    );
    footer.push(
      el("button", {
        class: "btn btn-danger btn-xs",
        type: "button",
        text: t("delete"),
        onclick: async () => {
          await deleteMoment(moment.id);
          closeModal();
        }
      })
    );
  } else if (ctx.onToggleMuteMoment) {
    const muted = Boolean(ctx.isMomentAuthorMuted?.(moment.authorId));
    footer.push(
      el("button", {
        class: "btn btn-secondary btn-xs",
        type: "button",
        text: muted
          ? (isEn ? "Unmute" : "إلغاء الكتم")
          : (isEn ? "Mute Moments" : "كتم لحظات المستخدم"),
        onclick: () => {
          ctx.onToggleMuteMoment(moment.authorId, !muted);
          showToast(muted ? (isEn ? "Unmuted." : "تم إلغاء الكتم.") : (isEn ? "Muted." : "تم كتم لحظات هذا المستخدم."));
          closeModal();
        }
      })
    );
  }
  footer.push(el("button", { class: "btn btn-secondary btn-xs", type: "button", text: t("close"), onclick: closeModal }));

  openModal({
    title: moment.authorName || t("momentsTitle"),
    bodyNodes,
    footerNodes: footer
  });
}

export async function openSafetyNumberModal(ctx, conversationId, title) {
  const { t } = ctx;
  const code = await getSafetyNumber(conversationId);
  openModal({
    title: `${t("safetyNumber")} — ${title}`,
    bodyNodes: [
      el("div", { class: "info-box", text: t("safetyNumberHint") }),
      el("div", { class: "safety-code", text: code }),
      el("div", { class: "info-box", style: { fontSize: "12px", color: "var(--text-secondary)" }, text: "AES-256-GCM • SHA-256 Key Derivation (NovaChat v1)" })
    ],
    footerNodes: [
      el("button", {
        class: "btn btn-primary",
        type: "button",
        text: t("copy"),
        onclick: async () => {
          await navigator.clipboard?.writeText(code).catch(() => {});
          showToast(t("copied"));
        }
      })
    ]
  });
}

export function openGroupInfoModal(ctx, conv) {
  const { t, myProfile, onLeftGroup } = ctx;
  const nodes = [
    el("div", { class: "info-box" },
      el("div", { style: { fontWeight: "700", fontSize: "16px" }, text: conv.groupTitle || "Group" }),
      conv.groupDescription ? el("div", { style: { marginTop: "4px", color: "var(--text-secondary)" }, text: conv.groupDescription }) : null,
      conv.inviteLinkCode ? el("div", { style: { marginTop: "8px", fontSize: "12.5px" } },
        el("span", { text: "Invite: " }),
        el("strong", { dir: "ltr", style: { color: "var(--accent)" }, text: conv.inviteLinkCode })
      ) : null
    ),
    el("div", { style: { fontWeight: "700", fontSize: "13px", marginBottom: "6px" }, text: `${t("members")} (${(conv.participantIds || []).length})` })
  ];
  for (const pid of conv.participantIds || []) {
    const name = (conv.participantNames || {})[pid] || pid.slice(0, 8);
    const isAdmin = (conv.adminIds || []).includes(pid) || conv.createdBy === pid;
    nodes.push(
      el("div", { class: "member-checkbox" },
        makeAvatarEl({ name, sizeClass: "sm" }),
        el("span", { style: { flex: "1" }, text: name }),
        isAdmin ? el("span", { style: { fontSize: "11px", color: "var(--accent)", fontWeight: "700" }, text: "Admin" }) : null
      )
    );
  }
  openModal({
    title: t("groupInfo"),
    bodyNodes: nodes,
    footerNodes: [
      el("button", {
        class: "btn btn-danger",
        type: "button",
        text: t("leaveGroup"),
        onclick: async () => {
          await leaveGroupConversation(conv, myProfile.userId);
          closeModal();
          onLeftGroup?.();
        }
      }),
      el("button", { class: "btn btn-secondary", type: "button", text: t("close"), onclick: closeModal })
    ]
  });
}

export function openPostCommentsModal(ctx, channel, post) {
  const { t, myProfile, lang } = ctx;
  const listEl = el("div", { style: { display: "flex", flexDirection: "column", gap: "8px", marginBottom: "12px", maxHeight: "300px", overflowY: "auto" } });
  const input = el("input", { class: "input", type: "text", placeholder: t("addCommentPlaceholder"), maxlength: "1000" });

  const unsub = subscribePostComments(channel.id, post.id, (comments) => {
    clear(listEl);
    if (!comments.length) {
      listEl.appendChild(el("div", { class: "info-box", text: "—" }));
      return;
    }
    for (const c of comments) {
      listEl.appendChild(
        el("div", { class: "info-box", style: { marginBottom: "0" } },
          el("div", { style: { display: "flex", justifyContent: "space-between", fontSize: "12px", marginBottom: "3px" } },
            el("strong", { style: { color: "var(--accent)" }, text: c.authorName || "User" }),
            el("span", { style: { color: "var(--text-secondary)" }, text: formatTime(c.createdAtMillis, lang) })
          ),
          el("div", { style: { whiteSpace: "pre-wrap" }, text: c.text })
        )
      );
    }
  });

  const sendComment = async () => {
    const text = input.value.trim();
    if (!text) return;
    input.value = "";
    try {
      await addPostComment(channel.id, post.id, myProfile, text);
    } catch {
      showToast(t("errorGeneric"));
    }
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      sendComment();
    }
  });

  openModal({
    title: t("comments"),
    bodyNodes: [
      listEl,
      el("div", { style: { display: "flex", gap: "8px" } },
        input,
        el("button", { class: "btn btn-primary", type: "button", text: t("send"), onclick: sendComment })
      )
    ]
  });

  const overlay = document.getElementById("modal-overlay");
  const obs = new MutationObserver(() => {
    if (overlay.classList.contains("hidden")) {
      unsub();
      obs.disconnect();
    }
  });
  obs.observe(overlay, { attributes: true, attributeFilter: ["class"] });
}

export function openSettingsModal(ctx) {
  const { t, myProfile, myInviteCode, lang, theme, onSetLang, onSetTheme, onProfileUpdated, deferredInstallPrompt } = ctx;
  const nameInput = el("input", { class: "input", type: "text", value: myProfile.displayName || "" });
  const bioInput = el("input", { class: "input", type: "text", value: myProfile.status || "" });
  const phoneInput = el("input", { class: "input", type: "tel", dir: "ltr", value: myProfile.phoneNumber || "" });

  const langBtn = el("button", {
    class: "btn btn-secondary",
    type: "button",
    style: { flex: "1" },
    text: lang === "ar" ? "English" : "العربية",
    onclick: () => {
      onSetLang(lang === "ar" ? "en" : "ar");
      closeModal();
    }
  });
  const themeBtn = el("button", {
    class: "btn btn-secondary",
    type: "button",
    style: { flex: "1" },
    text: `${t("themeLabel")}: ${theme === "dark" ? t("themeLight") : t("themeDark")}`,
    onclick: () => {
      onSetTheme(theme === "dark" ? "light" : "dark");
      closeModal();
    }
  });

  const body = [
    el("div", { style: { display: "flex", alignItems: "center", gap: "12px", marginBottom: "14px" } },
      makeAvatarEl({ name: myProfile.displayName, color: myProfile.avatarColor, photoBase64: myProfile.profilePhotoBase64, sizeClass: "lg" }),
      el("div", {},
        el("div", { style: { fontWeight: "700", fontSize: "16px" }, text: myProfile.displayName }),
        el("div", { style: { fontSize: "12px", color: "var(--text-secondary)" }, dir: "ltr", text: myProfile.email || "" }),
        el("div", { style: { fontSize: "12px", color: "var(--accent)", fontWeight: "700" }, dir: "ltr", text: myInviteCode })
      )
    ),
    el("div", { class: "field" }, el("label", { text: t("displayName") }), nameInput),
    el("div", { class: "field" }, el("label", { text: t("bioLabel") }), bioInput),
    el("div", { class: "field" }, el("label", { text: t("phoneLabel") }), phoneInput),
    el("div", { style: { display: "flex", gap: "8px", marginBottom: "12px" } }, langBtn, themeBtn)
  ];

  if (deferredInstallPrompt) {
    body.push(
      el("button", {
        class: "btn btn-secondary btn-full",
        type: "button",
        style: { marginBottom: "10px" },
        text: `📲 ${t("installPwa")}`,
        onclick: async () => {
          deferredInstallPrompt.prompt();
          await deferredInstallPrompt.userChoice.catch(() => {});
          closeModal();
        }
      })
    );
  }

  body.push(
    el("a", {
      href: APP_CONFIG.privacyPolicyUrl,
      target: "_blank",
      rel: "noopener noreferrer",
      class: "btn btn-ghost btn-full",
      text: t("privacyPolicy")
    })
  );

  openModal({
    title: t("settingsTitle"),
    bodyNodes: body,
    footerNodes: [
      el("button", {
        class: "btn btn-danger",
        type: "button",
        text: t("logout"),
        onclick: async () => {
          closeModal();
          await logoutUser();
        }
      }),
      el("button", {
        class: "btn btn-primary",
        type: "button",
        text: t("save"),
        onclick: async () => {
          try {
            const fresh = await saveUserProfileUpdates(myProfile.userId, {
              displayName: nameInput.value,
              status: bioInput.value,
              phoneNumber: phoneInput.value
            });
            onProfileUpdated(fresh);
            showToast(t("profileSaved"));
            closeModal();
          } catch {
            showToast(t("errorGeneric"));
          }
        }
      })
    ]
  });
}

export function openNovaAiModal(ctx) {
  const { t } = ctx;
  const hasProxy = Boolean((APP_CONFIG.aiProxyBaseUrl || "").trim());
  if (!hasProxy) {
    const isEn = ctx.lang === "en";
    openModal({
      title: t("novaAiTitle"),
      bodyNodes: [
        el("div", {
          class: "info-box",
          text: isEn
            ? "Nova AI is available right now inside the NovaChat Android app. To turn it on inside the standalone website, the AI proxy server needs to be connected (API keys are never placed in public web files for security)."
            : "مساعد Nova AI يعمل حالياً مباشرة داخل تطبيق أندرويد. لتشغيله داخل الموقع المستقل يحتاج إلى ربط خادم الذكاء الاصطناعي الخاص بك (لأننا لا نضع أي مفاتيح سرية داخل ملفات الموقع لحماية حسابك)."
        }),
        el("details", { class: "info-box", style: { fontSize: "12px" } },
          el("summary", { style: { cursor: "pointer", fontWeight: "700" }, text: isEn ? "Technical setup" : "إعداد تقني (للمطور)" }),
          el("div", { dir: "ltr", style: { fontFamily: "monospace", marginTop: "6px" }, text: 'firebase-config.js -> aiProxyBaseUrl: "https://your-cloud-ai-proxy.run.app"' })
        )
      ],
      footerNodes: [
        el("button", { class: "btn btn-primary", type: "button", text: t("close"), onclick: closeModal })
      ]
    });
    return;
  }

  const output = el("div", { class: "info-box", style: { minHeight: "80px", whiteSpace: "pre-wrap" }, text: "✨" });
  const input = el("textarea", { class: "textarea", placeholder: t("novaAiPromptPlaceholder") });
  const sendBtn = el("button", {
    class: "btn btn-primary",
    type: "button",
    text: t("sendAi"),
    onclick: async () => {
      const prompt = input.value.trim();
      if (!prompt) return;
      sendBtn.disabled = true;
      output.textContent = t("loading");
      try {
        const res = await askNovaAiProxy(prompt);
        output.textContent = res.text || res.reply || JSON.stringify(res);
      } catch (e) {
        output.textContent = `${t("errorGeneric")} (${e.message})`;
      } finally {
        sendBtn.disabled = false;
      }
    }
  });

  openModal({
    title: t("novaAiTitle"),
    bodyNodes: [output, el("div", { class: "field", style: { marginTop: "10px" } }, input)],
    footerNodes: [
      el("button", { class: "btn btn-secondary", type: "button", text: t("close"), onclick: closeModal }),
      sendBtn
    ]
  });
}
