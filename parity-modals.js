/**
 * NovaChat Web — Android-parity modals & sheets matching:
 * ChatThemePickerSheet.kt, CommunitiesScreens.kt, SmartSearchScreen.kt,
 * ChatInfoScreen.kt, ChatMediaGalleryModal.kt, ProfileScreen.kt,
 * LockedChatsVaultSection.kt, and LinkedDevicesSheet.kt.
 */
import {
  el,
  clear,
  svgIcon,
  makeAvatarEl,
  openImageLightbox,
  safeImageSrc,
  safeExternalUrl,
  showToast,
  openModal,
  closeModal,
  formatTime
} from "./ui-helpers.js";
import {
  CHAT_THEME_PRESETS,
  BUBBLE_SWATCHES,
  loadChatTheme,
  saveChatTheme,
  resolveChatThemePreset,
  isDarkHex,
  classifySavedWorkspace
} from "./chat-themes.js";
import { sha256Hex } from "./crypto.js";
import { renderQrCanvas } from "./qr.js";
import {
  createCommunity,
  joinOrLeaveCommunity,
  toggleConversationFlag,
  setConversationFolder,
  leaveGroupConversation,
  saveUserProfileUpdates,
  compressImageToBase64
} from "./firebase-service.js";

/* ==================== 1. CUSTOM CHAT THEME PICKER ==================== */

export function openChatThemeModal(ctx, convId) {
  const { isEn, onThemeChanged } = ctx;
  const current = loadChatTheme(convId);
  let draft = { ...current };

  const preview = el("div", { class: "theme-preview-box" });
  const presetsRow = el("div", { class: "theme-presets-grid" });
  const swatchesRow = el("div", { class: "bubble-swatches-row" });
  const doodleCheckbox = el("input", { type: "checkbox", checked: draft.showDoodlePattern !== false });

  const renderPreview = () => {
    const preset = resolveChatThemePreset(draft.presetId);
    const useDark = preset.isDark === null ? document.documentElement.getAttribute("data-theme") !== "light" : preset.isDark;
    const top = preset.isDark === null && !useDark ? preset.bgTopLight : preset.bgTop;
    const bot = preset.isDark === null && !useDark ? preset.bgBottomLight : preset.bgBottom;
    const outBg = draft.customOutgoingHex || (preset.isDark === null && !useDark ? preset.outgoingLight : preset.outgoing);
    const inBg = preset.isDark === null && !useDark ? preset.incomingLight : preset.incoming;
    const inText = isDarkHex(inBg) ? "#e9edef" : "#111b21";
    const outText = isDarkHex(outBg) ? "#ffffff" : "#111b21";

    preview.style.background = `linear-gradient(160deg, ${top}, ${bot})`;
    preview.classList.toggle("no-doodle", draft.showDoodlePattern === false);
    clear(preview);
    preview.appendChild(
      el("div", { class: "preview-bubble in", style: { background: inBg, color: inText }, text: isEn ? "Hey! Love this theme" : "أهلاً! مظهر المحادثة رائع" })
    );
    preview.appendChild(
      el("div", { class: "preview-bubble out", style: { background: outBg, color: outText }, text: isEn ? "Custom wallpaper & bubbles!" : "خلفية مخصصة وألوان فقاعات!" })
    );
  };

  const renderPresets = () => {
    clear(presetsRow);
    for (const p of CHAT_THEME_PRESETS) {
      const selected = draft.presetId === p.id;
      const swatchBg = p.id === "default" ? "linear-gradient(135deg,#0b141a 50%,#efeae2 50%)" : `linear-gradient(135deg,${p.bgTop},${p.bgBottom})`;
      presetsRow.appendChild(
        el("button", {
          type: "button",
          class: `theme-preset-card${selected ? " active" : ""}`,
          onclick: () => {
            draft.presetId = p.id;
            draft.customOutgoingHex = null;
            renderPreview();
            renderPresets();
            renderSwatches();
          }
        },
        el("span", { class: "theme-preset-swatch", style: { background: swatchBg } },
          selected ? svgIcon("check", { size: 16, strokeWidth: 2.5 }) : null
        ),
        el("span", { class: "theme-preset-name", text: isEn ? p.nameEn : p.nameAr }))
      );
    }
  };

  const renderSwatches = () => {
    clear(swatchesRow);
    for (const hex of BUBBLE_SWATCHES) {
      const active = (draft.customOutgoingHex || "").toLowerCase() === hex.toLowerCase();
      swatchesRow.appendChild(
        el("button", {
          type: "button",
          class: `bubble-swatch${active ? " active" : ""}`,
          style: { background: hex, color: isDarkHex(hex) ? "#fff" : "#111b21" },
          "aria-label": hex,
          onclick: () => {
            draft.customOutgoingHex = active ? null : hex;
            renderPreview();
            renderSwatches();
          }
        }, active ? svgIcon("check", { size: 15, strokeWidth: 2.6 }) : null)
      );
    }
  };

  doodleCheckbox.addEventListener("change", () => {
    draft.showDoodlePattern = doodleCheckbox.checked;
    renderPreview();
  });

  renderPreview();
  renderPresets();
  renderSwatches();

  openModal({
    title: isEn ? "Custom Chat Theme" : "تخصيص مظهر الدردشة",
    bodyNodes: [
      preview,
      el("div", { class: "section-label", text: isEn ? "Wallpaper Presets" : "قوالب الخلفية" }),
      presetsRow,
      el("div", { class: "section-label", text: isEn ? "Outgoing Bubble Color" : "لون فقاعات رسائلك" }),
      swatchesRow,
      el("label", { class: "toggle-row" },
        el("span", { text: isEn ? "Show doodle pattern" : "إظهار النقش الهندسي في الخلفية" }),
        doodleCheckbox
      )
    ],
    footerNodes: [
      el("button", {
        class: "btn btn-secondary",
        type: "button",
        text: isEn ? "Apply to All" : "تطبيق للكل",
        onclick: () => {
          saveChatTheme(convId, draft, true);
          onThemeChanged?.();
          closeModal();
          showToast(isEn ? "Theme applied to all chats" : "تم تطبيق المظهر على جميع المحادثات");
        }
      }),
      el("button", {
        class: "btn btn-primary",
        type: "button",
        text: isEn ? "Save Theme" : "حفظ المظهر",
        onclick: () => {
          saveChatTheme(convId, draft, false);
          onThemeChanged?.();
          closeModal();
          showToast(isEn ? "Chat theme updated" : "تم تحديث مظهر الدردشة");
        }
      })
    ]
  });
}

/* ==================== 2. COMMUNITIES DIRECTORY ==================== */

export function openCommunitiesModal(ctx) {
  const { isEn, myProfile, myCommunities, publicCommunities } = ctx;
  const uid = myProfile.userId;
  const body = el("div", { style: { display: "flex", flexDirection: "column", gap: "12px" } });

  const renderList = () => {
    clear(body);
    const myIds = new Set(myCommunities.map((c) => c.id));
    const discover = publicCommunities.filter((c) => !myIds.has(c.id));

    const createToggle = el("button", {
      class: "btn btn-primary btn-full",
      type: "button",
      onclick: () => renderCreateForm()
    }, svgIcon("plus", { size: 17 }), el("span", { text: isEn ? "Create New Community" : "إنشاء مجتمع جديد" }));
    body.appendChild(createToggle);

    if (myCommunities.length > 0) {
      body.appendChild(el("div", { class: "section-label", text: isEn ? "My Communities" : "مجتمعاتي" }));
      for (const c of myCommunities) {
        const isOwner = c.ownerId === uid;
        body.appendChild(
          el("div", { class: "parity-card" },
            makeAvatarEl({ name: c.title || "C", color: c.avatarColor || "#00a884", sizeClass: "sm" }),
            el("div", { style: { flex: "1", minWidth: "0" } },
              el("div", { style: { fontWeight: "700", fontSize: "14px" }, text: c.title || "Community" }),
              el("div", { style: { fontSize: "12px", color: "var(--text-secondary)" }, text: `${(c.memberIds || []).length} ${isEn ? "members" : "عضو"} • ${c.inviteCode || ""}` })
            ),
            !isOwner
              ? el("button", {
                  class: "btn btn-secondary btn-xs",
                  type: "button",
                  text: isEn ? "Leave" : "مغادرة",
                  onclick: async () => {
                    await joinOrLeaveCommunity(c, uid, false);
                    closeModal();
                    showToast(isEn ? "Left community" : "تمت مغادرة المجتمع");
                  }
                })
              : el("span", { class: "pill-tag", text: isEn ? "Owner" : "المالك" })
          )
        );
      }
    }

    body.appendChild(el("div", { class: "section-label", text: isEn ? "Discover Public Communities" : "استكشف المجتمعات العامة" }));
    if (!discover.length) {
      body.appendChild(
        el("div", { class: "info-box", style: { textAlign: "center" }, text: isEn ? "No public communities to join right now." : "لا توجد مجتمعات عامة متاحة حالياً — يمكنك إنشاء مجتمعك الأول." })
      );
    } else {
      for (const c of discover) {
        body.appendChild(
          el("div", { class: "parity-card" },
            makeAvatarEl({ name: c.title || "C", color: c.avatarColor || "#027eb5", sizeClass: "sm" }),
            el("div", { style: { flex: "1", minWidth: "0" } },
              el("div", { style: { fontWeight: "700", fontSize: "14px" }, text: c.title || "Community" }),
              el("div", { style: { fontSize: "12px", color: "var(--text-secondary)" }, text: c.description || `${(c.memberIds || []).length} ${isEn ? "members" : "عضو"}` })
            ),
            el("button", {
              class: "btn btn-primary btn-xs",
              type: "button",
              text: isEn ? "Join" : "انضمام",
              onclick: async () => {
                await joinOrLeaveCommunity(c, uid, true);
                closeModal();
                showToast(isEn ? "Joined community" : "تم الانضمام إلى المجتمع");
              }
            })
          )
        );
      }
    }
  };

  const renderCreateForm = () => {
    clear(body);
    const titleInput = el("input", { class: "input", type: "text", placeholder: isEn ? "Community title" : "اسم المجتمع" });
    const descInput = el("textarea", { class: "textarea", placeholder: isEn ? "Description (optional)" : "وصف مختصر (اختياري)" });
    const pubCheck = el("input", { type: "checkbox", checked: true });
    body.appendChild(
      el("div", { class: "field" }, el("label", { text: isEn ? "Title" : "الاسم" }), titleInput),
      el("div", { class: "field" }, el("label", { text: isEn ? "Description" : "الوصف" }), descInput),
      el("label", { class: "toggle-row" }, el("span", { text: isEn ? "Public (discoverable)" : "عام (ظاهر للجميع)" }), pubCheck),
      el("div", { style: { display: "flex", gap: "8px", marginTop: "8px" } },
        el("button", { class: "btn btn-secondary", type: "button", text: isEn ? "Back" : "رجوع", onclick: renderList }),
        el("button", {
          class: "btn btn-primary",
          type: "button",
          style: { flex: "1" },
          text: isEn ? "Create" : "إنشاء",
          onclick: async () => {
            const title = titleInput.value.trim();
            if (!title) return;
            try {
              await createCommunity(myProfile, { title, description: descInput.value.trim(), isPublic: pubCheck.checked });
              closeModal();
              showToast(isEn ? "Community created" : "تم إنشاء المجتمع بنجاح");
            } catch {
              showToast(isEn ? "Could not create community" : "تعذر إنشاء المجتمع");
            }
          }
        })
      )
    );
  };

  renderList();
  openModal({
    title: isEn ? "Communities" : "المجتمعات",
    bodyNodes: [body]
  });
}

/* ==================== 3. SMART SEARCH ==================== */

export function openSmartSearchModal(ctx) {
  const { isEn, conversations, activeMessages, getConversationDisplay, onOpenConversation } = ctx;
  let filter = "all";
  const input = el("input", {
    class: "input",
    type: "search",
    placeholder: isEn ? "Search chats, messages, files, links..." : "ابحث في المحادثات أو الرسائل أو الملفات والروابط..."
  });
  const chipsRow = el("div", { class: "folder-chips", style: { padding: "4px 0 8px", borderBottom: "none" } });
  const results = el("div", { style: { display: "flex", flexDirection: "column", gap: "6px" } });

  const filters = [
    ["all", isEn ? "All" : "الكل"],
    ["media", isEn ? "Media" : "الوسائط"],
    ["files", isEn ? "Files" : "الملفات"],
    ["links", isEn ? "Links" : "الروابط"],
    ["starred", isEn ? "Starred" : "المميزة بنجمة"]
  ];

  const renderResults = () => {
    clear(results);
    const q = input.value.trim().toLowerCase();

    if (filter === "all") {
      const matchedConvs = conversations.filter((c) => {
        const disp = getConversationDisplay(c);
        if (!q) return false;
        return disp.title.toLowerCase().includes(q) || String(c.lastMessageText || "").toLowerCase().includes(q);
      });
      if (matchedConvs.length) {
        results.appendChild(el("div", { class: "section-label", text: isEn ? "Conversations" : "المحادثات" }));
        for (const c of matchedConvs) {
          const disp = getConversationDisplay(c);
          results.appendChild(
            el("button", {
              class: "parity-card clickable",
              type: "button",
              onclick: () => {
                closeModal();
                onOpenConversation(c.id);
              }
            },
            makeAvatarEl({ name: disp.title, color: disp.color, sizeClass: "sm" }),
            el("div", { style: { flex: "1", minWidth: "0", textAlign: "start" } },
              el("div", { style: { fontWeight: "700", fontSize: "14px" }, text: disp.title }),
              el("div", { style: { fontSize: "12px", color: "var(--text-secondary)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }, text: c.lastMessageText || "" })
            ))
          );
        }
      }
    }

    const matchedMsgs = (activeMessages || []).filter((m) => {
      if (m.isDeletedForEveryone || m.messageType === "deleted") return false;
      const cls = classifySavedWorkspace(m);
      if (filter === "media" && !cls.isMedia) return false;
      if (filter === "files" && !cls.isFile) return false;
      if (filter === "links" && !cls.hasUrl) return false;
      if (filter === "starred" && !m.isStarred) return false;
      if (!q) return filter !== "all";
      return String(m.plainText || "").toLowerCase().includes(q) ||
        String(m.caption || "").toLowerCase().includes(q) ||
        String(m.fileName || "").toLowerCase().includes(q);
    });

    if (matchedMsgs.length) {
      results.appendChild(el("div", { class: "section-label", text: isEn ? "Messages in Open Chat" : "الرسائل في المحادثة المفتوحة" }));
      for (const m of matchedMsgs.slice(0, 40)) {
        results.appendChild(
          el("div", { class: "info-box", style: { marginBottom: "0" } },
            el("div", { style: { display: "flex", justifyContent: "space-between", fontSize: "11.5px", color: "var(--accent)", fontWeight: "700", marginBottom: "3px" } },
              el("span", { text: m.senderName || "NovaChat" }),
              el("span", { text: formatTime(m.createdAtMillis || 0, ctx.lang) })
            ),
            el("div", { style: { fontSize: "13px" }, text: m.fileName || m.caption || m.plainText || m.messageType })
          )
        );
      }
    }

    if (!results.firstChild) {
      results.appendChild(
        el("div", { class: "info-box", style: { textAlign: "center" }, text: q ? (isEn ? "No matching results" : "لا توجد نتائج مطابقة") : (isEn ? "Type a keyword or pick a filter above." : "اكتب كلمة للبحث أو اختر أحد الفلاتر بالأعلى.") })
      );
    }
  };

  const renderChips = () => {
    clear(chipsRow);
    for (const [key, label] of filters) {
      chipsRow.appendChild(
        el("button", {
          type: "button",
          class: `chip${filter === key ? " active" : ""}`,
          text: label,
          onclick: () => {
            filter = key;
            renderChips();
            renderResults();
          }
        })
      );
    }
  };

  input.addEventListener("input", renderResults);
  renderChips();
  renderResults();

  openModal({
    title: isEn ? "Smart Search" : "البحث الذكي",
    bodyNodes: [input, chipsRow, results]
  });
}

/* ==================== 4. CHAT INFO & MEDIA GALLERY ==================== */

export function openChatInfoAndGalleryModal(ctx, conv) {
  const { isEn, myProfile, activeMessages, getConversationDisplay, customFolders, onOpenSafety, onOpenTheme, onRefresh, onLeftGroup } = ctx;
  const uid = myProfile.userId;
  const disp = getConversationDisplay(conv);
  const pinned = (conv.pinnedByIds || []).includes(uid);
  const archived = (conv.archivedByIds || []).includes(uid);
  const locked = (conv.lockedByIds || []).includes(uid);
  let galleryTab = "media";

  const galleryGrid = el("div", { class: "gallery-content" });
  const tabsBar = el("div", { class: "folder-chips", style: { padding: "4px 0 8px", borderBottom: "none" } });

  const renderGallery = () => {
    clear(galleryGrid);
    const msgs = (activeMessages || []).filter((m) => !m.isDeletedForEveryone && m.messageType !== "deleted");
    const filtered = msgs.filter((m) => {
      const c = classifySavedWorkspace(m);
      if (galleryTab === "media") return c.isMedia;
      if (galleryTab === "files") return c.isFile;
      if (galleryTab === "links") return c.hasUrl;
      return Boolean(m.isStarred);
    });
    if (!filtered.length) {
      galleryGrid.appendChild(el("div", { class: "info-box", style: { textAlign: "center" }, text: isEn ? "Nothing here yet." : "لا توجد عناصر في هذا القسم بعد." }));
      return;
    }
    if (galleryTab === "media") {
      const grid = el("div", { class: "media-thumb-grid" });
      for (const m of filtered) {
        const src = safeImageSrc(m.plainText);
        if (src) {
          grid.appendChild(
            el("img", {
              src,
              alt: m.caption || "Photo",
              class: "media-thumb",
              onclick: () => openImageLightbox(src, m.caption || m.fileName || "Photo")
            })
          );
        } else {
          grid.appendChild(
            el("div", { class: "media-thumb-placeholder" }, svgIcon(m.messageType === "video" ? "video" : "mic", { size: 18 }))
          );
        }
      }
      galleryGrid.appendChild(grid);
    } else {
      for (const m of filtered) {
        const safeUrl = galleryTab === "links" ? safeExternalUrl((String(m.plainText || "").match(/https?:\/\/\S+/i) || [])[0] || "") : "";
        galleryGrid.appendChild(
          el("div", { class: "info-box", style: { marginBottom: "6px" } },
            el("div", { style: { fontWeight: "600", fontSize: "13px" }, text: m.fileName || m.caption || m.plainText || "" }),
            safeUrl ? el("a", { href: safeUrl, target: "_blank", rel: "noopener noreferrer", style: { color: "var(--accent)", fontSize: "12px" }, text: safeUrl }) : null
          )
        );
      }
    }
  };

  const renderTabs = () => {
    clear(tabsBar);
    const items = [
      ["media", isEn ? "Media" : "الوسائط"],
      ["files", isEn ? "Files" : "الملفات"],
      ["links", isEn ? "Links" : "الروابط"],
      ["starred", isEn ? "Starred" : "المميزة"]
    ];
    for (const [k, label] of items) {
      tabsBar.appendChild(
        el("button", {
          type: "button",
          class: `chip${galleryTab === k ? " active" : ""}`,
          text: label,
          onclick: () => {
            galleryTab = k;
            renderTabs();
            renderGallery();
          }
        })
      );
    }
  };

  const folderSelect = el("select", { class: "select" });
  const folderOptions = ["الكل", ...(customFolders || [])];
  for (const f of folderOptions) {
    const opt = el("option", { value: f, text: f === "الكل" ? (isEn ? "All (Default)" : "الكل (افتراضي)") : f });
    if ((conv.folderCategory || "الكل") === f) opt.selected = true;
    folderSelect.appendChild(opt);
  }
  folderSelect.addEventListener("change", async () => {
    await setConversationFolder(conv.id, folderSelect.value);
    showToast(isEn ? "Folder updated" : "تم نقل المحادثة إلى المجلد");
    onRefresh?.();
  });

  renderTabs();
  renderGallery();

  const headerCard = el("div", { style: { display: "flex", flexDirection: "column", alignItems: "center", gap: "6px", marginBottom: "12px", textAlign: "center" } },
    makeAvatarEl({ name: disp.title, color: disp.color, sizeClass: "lg" }),
    el("div", { style: { fontWeight: "800", fontSize: "17px" }, text: disp.title }),
    disp.isGroup && conv.inviteCode
      ? el("div", { style: { fontSize: "12px", color: "var(--accent)", fontWeight: "700" }, text: `${isEn ? "Invite Code" : "كود المجموعة"}: ${conv.inviteCode}` })
      : el("div", { style: { fontSize: "12px", color: "var(--accent)", fontWeight: "600" }, text: isEn ? "End-to-end encrypted (AES-256-GCM)" : "مشفرة من طرف إلى طرف (AES-256-GCM)" })
  );

  const quickGrid = el("div", { class: "chat-info-actions" },
    el("button", { class: "btn btn-secondary btn-xs", type: "button", onclick: () => { closeModal(); onOpenTheme?.(conv.id); } }, svgIcon("palette", { size: 15 }), el("span", { text: isEn ? "Theme" : "المظهر" })),
    el("button", { class: "btn btn-secondary btn-xs", type: "button", onclick: () => { closeModal(); onOpenSafety?.(conv.id, disp.title); } }, svgIcon("shield", { size: 15 }), el("span", { text: isEn ? "Security" : "الأمان" })),
    el("button", { class: "btn btn-secondary btn-xs", type: "button", onclick: async () => { await toggleConversationFlag(conv.id, "pinnedByIds", uid, !pinned); closeModal(); showToast(pinned ? (isEn ? "Unpinned" : "تم إلغاء التثبيت") : (isEn ? "Pinned" : "تم تثبيت المحادثة")); } }, svgIcon("pin", { size: 15 }), el("span", { text: pinned ? (isEn ? "Unpin" : "إلغاء التثبيت") : (isEn ? "Pin" : "تثبيت") })),
    el("button", { class: "btn btn-secondary btn-xs", type: "button", onclick: async () => { await toggleConversationFlag(conv.id, "archivedByIds", uid, !archived); closeModal(); showToast(archived ? (isEn ? "Unarchived" : "تم إلغاء الأرشفة") : (isEn ? "Archived" : "تمت الأرشفة")); } }, svgIcon("archive", { size: 15 }), el("span", { text: archived ? (isEn ? "Unarchive" : "إلغاء الأرشفة") : (isEn ? "Archive" : "أرشفة") })),
    el("button", { class: "btn btn-secondary btn-xs", type: "button", onclick: async () => { await toggleConversationFlag(conv.id, "lockedByIds", uid, !locked); closeModal(); showToast(locked ? (isEn ? "Removed from Vault" : "تم فك القفل ونقلها للخارج") : (isEn ? "Moved to Locked Vault" : "تم قفل المحادثة ونقلها للخزنة")); } }, svgIcon(locked ? "unlock" : "lock", { size: 15 }), el("span", { text: locked ? (isEn ? "Unlock Chat" : "فك القفل") : (isEn ? "Lock Chat" : "قفل بالخزنة") }))
  );

  const nodes = [
    headerCard,
    quickGrid,
    el("div", { class: "field", style: { marginTop: "10px" } },
      el("label", { text: isEn ? "Conversation Folder" : "مجلد المحادثة" }),
      folderSelect
    ),
    el("div", { class: "section-label", text: isEn ? "Media, Links & Files" : "الوسائط والروابط والملفات" }),
    tabsBar,
    galleryGrid
  ];

  if (disp.isGroup) {
    nodes.push(
      el("button", {
        class: "btn btn-danger btn-full",
        type: "button",
        style: { marginTop: "12px" },
        text: isEn ? "Leave Group" : "مغادرة المجموعة",
        onclick: async () => {
          await leaveGroupConversation(conv, uid);
          closeModal();
          onLeftGroup?.();
          showToast(isEn ? "Left group" : "تمت مغادرة المجموعة");
        }
      })
    );
  }

  openModal({
    title: isEn ? "Chat Info & Media" : "معلومات المحادثة والوسائط",
    bodyNodes: nodes
  });
}

/* ==================== 5. PROFILE MODAL ==================== */

export function openProfileModal(ctx) {
  const { isEn, myProfile, myInviteCode, onProfileUpdated } = ctx;
  const nameInput = el("input", { class: "input", type: "text", value: myProfile.displayName || "" });
  const bioInput = el("textarea", { class: "textarea", value: myProfile.status || "" });
  const phoneInput = el("input", { class: "input", type: "tel", dir: "ltr", value: myProfile.phoneNumber || "" });
  let nextPhoto = myProfile.profilePhotoBase64 || "";

  const avatarWrap = el("div", { style: { display: "flex", flexDirection: "column", alignItems: "center", gap: "8px", marginBottom: "10px" } });
  const renderAvatarPreview = () => {
    clear(avatarWrap);
    avatarWrap.appendChild(makeAvatarEl({ name: nameInput.value || myProfile.displayName, color: myProfile.avatarColor, photoBase64: nextPhoto, sizeClass: "lg" }));
  };
  renderAvatarPreview();

  const fileInput = el("input", { type: "file", accept: "image/*", class: "hidden" });
  fileInput.addEventListener("change", async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const b64 = await compressImageToBase64(f, 384, 0.78);
      nextPhoto = `data:image/jpeg;base64,${b64}`;
      renderAvatarPreview();
    } catch {
      showToast(isEn ? "Image load failed" : "تعذر قراءة الصورة");
    }
  });

  const qrCanvas = document.createElement("canvas");
  qrCanvas.width = 160;
  qrCanvas.height = 160;
  if (myInviteCode) renderQrCanvas(`novachat://invite?c=${myInviteCode}`, qrCanvas, 160);

  openModal({
    title: isEn ? "My Profile" : "الملف الشخصي",
    bodyNodes: [
      avatarWrap,
      el("div", { style: { display: "flex", justifyContent: "center", marginBottom: "10px" } },
        fileInput,
        el("button", { class: "btn btn-secondary btn-xs", type: "button", onclick: () => fileInput.click() }, svgIcon("camera", { size: 15 }), el("span", { text: isEn ? "Change Photo" : "تغيير الصورة" }))
      ),
      el("div", { class: "field" }, el("label", { text: isEn ? "Display Name" : "الاسم المعروض" }), nameInput),
      el("div", { class: "field" }, el("label", { text: isEn ? "About / Bio" : "النبذة" }), bioInput),
      el("div", { class: "field" }, el("label", { text: isEn ? "Phone (optional)" : "رقم الهاتف (اختياري)" }), phoneInput),
      el("div", { class: "info-box", style: { textAlign: "center" } },
        el("div", { style: { fontSize: "12px", color: "var(--text-secondary)", marginBottom: "4px" }, text: isEn ? "Your Invite Code" : "كود الدعوة الخاص بك" }),
        el("div", { style: { fontWeight: "800", color: "var(--accent)", fontSize: "18px", letterSpacing: "0.06em" }, dir: "ltr", text: myInviteCode || "" }),
        el("div", { style: { display: "inline-flex", background: "#fff", padding: "8px", borderRadius: "12px", marginTop: "8px" } }, qrCanvas),
        el("div", { style: { marginTop: "8px" } },
          el("button", {
            class: "btn btn-secondary btn-xs",
            type: "button",
            onclick: async () => {
              await navigator.clipboard?.writeText(myInviteCode || "").catch(() => {});
              showToast(isEn ? "Copied!" : "تم النسخ!");
            }
          }, svgIcon("copy", { size: 14 }), el("span", { text: isEn ? "Copy Code" : "نسخ الكود" }))
        )
      )
    ],
    footerNodes: [
      el("button", {
        class: "btn btn-primary",
        type: "button",
        text: isEn ? "Save Profile" : "حفظ التغييرات",
        onclick: async () => {
          try {
            const updates = {
              displayName: nameInput.value.trim() || myProfile.displayName,
              status: bioInput.value.trim(),
              phoneNumber: phoneInput.value.trim(),
              profilePhotoBase64: nextPhoto
            };
            await saveUserProfileUpdates(myProfile.userId, updates);
            onProfileUpdated?.(updates);
            closeModal();
            showToast(isEn ? "Profile saved" : "تم حفظ الملف الشخصي");
          } catch {
            showToast(isEn ? "Failed to save profile" : "تعذر حفظ البيانات");
          }
        }
      })
    ]
  });
}

/* ==================== 6. LINKED DEVICES QR MODAL ==================== */

export function openLinkedDevicesModal(ctx) {
  const { isEn, myInviteCode, myProfile } = ctx;
  const qrCanvas = document.createElement("canvas");
  qrCanvas.width = 190;
  qrCanvas.height = 190;
  renderQrCanvas(`novachat://invite?c=${myInviteCode || ""}`, qrCanvas, 190);

  openModal({
    title: isEn ? "Linked Devices & Invite QR" : "الأجهزة المرتبطة ورمز الدعوة",
    bodyNodes: [
      el("div", { style: { display: "flex", flexDirection: "column", alignItems: "center", gap: "10px", textAlign: "center" } },
        el("div", { class: "info-box", style: { width: "100%" }, text: isEn ? "This browser is currently signed in as a NovaChat companion session synced live with your Android app." : "هذا المتصفح متصل الآن بحسابك ومتزامن لحظياً مع تطبيق NovaChat على أندرويد." }),
        el("div", { class: "qr-canvas-wrap" }, qrCanvas),
        el("div", { style: { fontWeight: "800", fontSize: "17px", color: "var(--accent)", letterSpacing: "0.06em" }, dir: "ltr", text: myInviteCode || "" }),
        el("div", { style: { fontSize: "12.5px", color: "var(--text-secondary)" }, text: myProfile.email || "" }),
        el("button", {
          class: "btn btn-secondary btn-xs",
          type: "button",
          onclick: async () => {
            await navigator.clipboard?.writeText(myInviteCode || "").catch(() => {});
            showToast(isEn ? "Code copied" : "تم نسخ الكود");
          }
        }, svgIcon("copy", { size: 14 }), el("span", { text: isEn ? "Copy Invite Code" : "نسخ كود الدعوة" }))
      )
    ]
  });
}

/* ==================== 7. VAULT PIN MODAL & ADD FOLDER MODAL ==================== */

export function openVaultPinModal(ctx, { mode = "unlock", onSuccess }) {
  const { isEn } = ctx;
  const savedHash = localStorage.getItem("novachat_vault_pin_hash") || "";
  const effectiveMode = !savedHash ? "setup" : mode;
  const input = el("input", {
    class: "input",
    type: "password",
    inputmode: "numeric",
    maxlength: "8",
    dir: "ltr",
    placeholder: effectiveMode === "setup" ? (isEn ? "Choose 4–8 digit PIN" : "اختر رمز PIN من 4–8 أرقام") : (isEn ? "Enter Vault PIN" : "أدخل رمز الخزنة")
  });
  const errBox = el("div", { class: "auth-error hidden", style: { marginTop: "8px", marginBottom: "0" } });

  openModal({
    title: effectiveMode === "setup"
      ? (isEn ? "Set Locked Chats PIN" : "تعيين رمز قفل الخزنة")
      : (isEn ? "Unlock Locked Chats Vault" : "فتح خزنة المحادثات المقفلة"),
    bodyNodes: [
      el("div", { class: "info-box", text: isEn ? "Protect hidden locked chats inside this browser." : "احمِ المحادثات المقفلة والمخفية داخل هذا المتصفح برمز سري." }),
      input,
      errBox
    ],
    footerNodes: [
      el("button", {
        class: "btn btn-primary",
        type: "button",
        text: effectiveMode === "setup" ? (isEn ? "Save & Unlock" : "حفظ وفتح") : (isEn ? "Unlock" : "فتح الخزنة"),
        onclick: async () => {
          const pin = input.value.trim();
          if (pin.length < 4) {
            errBox.textContent = isEn ? "PIN must be at least 4 digits." : "الرمز يجب أن يكون 4 أرقام على الأقل.";
            errBox.classList.remove("hidden");
            return;
          }
          const h = await sha256Hex(`vault:${pin}`);
          if (effectiveMode === "setup") {
            localStorage.setItem("novachat_vault_pin_hash", h);
            closeModal();
            onSuccess?.();
            showToast(isEn ? "Vault PIN set" : "تم تعيين رمز الخزنة");
          } else if (h === savedHash) {
            closeModal();
            onSuccess?.();
          } else {
            errBox.textContent = isEn ? "Incorrect PIN." : "الرمز غير صحيح.";
            errBox.classList.remove("hidden");
          }
        }
      })
    ]
  });
}

export function openAddFolderModal(ctx) {
  const { isEn, onAddFolder } = ctx;
  const input = el("input", {
    class: "input",
    type: "text",
    maxlength: "24",
    placeholder: isEn ? "e.g. Work, Family, Study" : "مثال: العمل، العائلة، الدراسة"
  });
  openModal({
    title: isEn ? "New Chat Folder" : "إنشاء مجلد محادثات جديد",
    bodyNodes: [
      el("div", { class: "field" }, el("label", { text: isEn ? "Folder Name" : "اسم المجلد" }), input)
    ],
    footerNodes: [
      el("button", {
        class: "btn btn-primary",
        type: "button",
        text: isEn ? "Add Folder" : "إضافة المجلد",
        onclick: () => {
          const name = input.value.trim();
          if (!name) return;
          onAddFolder?.(name);
          closeModal();
        }
      })
    ]
  });
}
