/**
 * NovaChat Web — Batch 2 In-Chat Productivity & Group Collaboration Modals
 * Zero innerHTML/XSS. Directly synced with Android Firestore collections:
 *  - conversations/{id}/scheduled_messages
 *  - reminders
 *  - conversations/{id}/polls (with Multiple Answers & Quiz Mode)
 *  - conversations/{id}/events (with Going / Maybe / Not Going RSVP)
 *  - conversations/{id}/topics
 *  - AES-256-GCM Message Forwarding
 */
import { el, clear, svgIcon, openModal, closeModal, showToast } from "./ui-helpers.js";
import {
  subscribeScheduledMessages,
  createScheduledMessage,
  markScheduledDelivered,
  deleteScheduledMessage,
  subscribeReminders,
  createReminder,
  toggleReminderDone,
  deleteReminder,
  subscribeGroupPolls,
  createGroupPoll,
  voteGroupPoll,
  closeGroupPoll,
  subscribeGroupEvents,
  createGroupEvent,
  rsvpGroupEvent,
  deleteGroupEvent,
  subscribeGroupTopics,
  createGroupTopic,
  deleteGroupTopic,
  sendEncryptedMessage
} from "./firebase-service.js";

function toLocalDateTimeInputValue(ms) {
  const d = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function attachModalCleanup(cleanupFn) {
  const overlay = document.getElementById("modal-overlay");
  const closeBtn = document.getElementById("modal-close-btn");
  const onOutside = (e) => {
    if (e.target === overlay) {
      cleanupFn();
      overlay.removeEventListener("click", onOutside);
    }
  };
  overlay?.addEventListener("click", onOutside);
  closeBtn?.addEventListener("click", cleanupFn, { once: true });
}

export function openScheduledMessagesModal({ isEn = false, conv, myProfile, lang = "ar" }) {
  const listWrap = el("div", { class: "prod-list" });
  const textInput = el("textarea", {
    class: "input",
    rows: 2,
    placeholder: isEn ? "Write message to schedule..." : "اكتب الرسالة المراد جدولتها..."
  });
  const dtInput = el("input", {
    type: "datetime-local",
    class: "input",
    value: toLocalDateTimeInputValue(Date.now() + 60 * 60 * 1000)
  });

  const saveBtn = el("button", {
    type: "button",
    class: "btn btn-primary btn-full",
    text: isEn ? "Schedule Message" : "جدولة الرسالة",
    onclick: async () => {
      const text = textInput.value.trim();
      const targetMs = new Date(dtInput.value).getTime();
      if (!text || !Number.isFinite(targetMs)) {
        showToast(isEn ? "Enter message and valid time." : "أدخل نص الرسالة ووقتاً صحيحاً.");
        return;
      }
      saveBtn.disabled = true;
      try {
        await createScheduledMessage({ convId: conv.id, myProfile, plainContent: text, scheduledDeliveryTime: targetMs });
        textInput.value = "";
        showToast(isEn ? "Message scheduled!" : "تمت جدولة الرسالة بنجاح.");
      } catch {
        showToast(isEn ? "Could not schedule message." : "تعذر جدولة الرسالة.");
      } finally {
        saveBtn.disabled = false;
      }
    }
  });

  const unsub = subscribeScheduledMessages(conv.id, (items) => {
    clear(listWrap);
    if (!items.length) {
      listWrap.appendChild(el("div", {
        class: "info-box",
        text: isEn ? "No scheduled messages yet." : "لا توجد رسائل مجدولة حالياً."
      }));
      return;
    }
    for (const item of items) {
      const when = item.scheduledDeliveryTime
        ? new Date(item.scheduledDeliveryTime).toLocaleString(lang === "ar" ? "ar-EG" : "en-US")
        : "";
      const due = item.scheduledDeliveryTime && item.scheduledDeliveryTime <= Date.now() && !item.isDelivered;
      listWrap.appendChild(el("div", { class: "prod-card" },
        el("div", { class: "prod-card-top" },
          el("span", { class: "prod-card-meta", text: `${item.isDelivered ? "✅ " : due ? "⏰ " : "🕒 "}${when}` }),
          el("div", { class: "prod-card-actions" },
            !item.isDelivered
              ? el("button", {
                  type: "button",
                  class: "btn btn-primary btn-xs",
                  text: isEn ? "Send Now" : "إرسال الآن",
                  onclick: async () => {
                    try {
                      await sendEncryptedMessage({
                        conversation: conv,
                        myProfile,
                        plainContent: item.plainContent,
                        messageType: "text"
                      });
                      await markScheduledDelivered(conv.id, item.id);
                      showToast(isEn ? "Sent!" : "تم الإرسال!");
                    } catch {
                      showToast(isEn ? "Send failed." : "فشل الإرسال.");
                    }
                  }
                })
              : null,
            el("button", {
              type: "button",
              class: "icon-btn",
              style: { width: "32px", height: "32px", minWidth: "32px", minHeight: "32px", color: "var(--danger)" },
              "aria-label": isEn ? "Delete" : "حذف",
              onclick: () => deleteScheduledMessage(conv.id, item.id)
            }, svgIcon("trash", { size: 15 }))
          )
        ),
        el("div", { class: "prod-card-body", text: item.plainContent || "" })
      ));
    }
  });

  attachModalCleanup(() => unsub());

  openModal({
    title: isEn ? "Scheduled Messages" : "الرسائل المجدولة",
    bodyNodes: [
      el("div", { class: "info-box", text: isEn ? "Scheduled messages sync with NovaChat Android. On the web, you can also press Send Now anytime." : "تتزامن الرسائل المجدولة مع تطبيق أندرويد مباشرة، ويمكنك أيضاً الضغط على «إرسال الآن» في أي وقت من الويب." }),
      el("div", { class: "prod-form" }, textInput, dtInput, saveBtn),
      el("div", { class: "section-label", text: isEn ? "Scheduled Queue" : "قائمة الرسائل المجدولة" }),
      listWrap
    ]
  });
}

export function openSmartRemindersModal({ isEn = false, conv = null, myProfile, lang = "ar" }) {
  const listWrap = el("div", { class: "prod-list" });
  const titleInput = el("input", {
    type: "text",
    class: "input",
    placeholder: isEn ? "Reminder title..." : "عنوان التذكير..."
  });
  const detailsInput = el("textarea", {
    class: "input",
    rows: 2,
    placeholder: isEn ? "Optional details..." : "تفاصيل إضافية (اختياري)..."
  });
  const dtInput = el("input", {
    type: "datetime-local",
    class: "input",
    value: toLocalDateTimeInputValue(Date.now() + 2 * 60 * 60 * 1000)
  });

  const addBtn = el("button", {
    type: "button",
    class: "btn btn-primary btn-full",
    text: isEn ? "Add Reminder" : "إضافة تذكير",
    onclick: async () => {
      const title = titleInput.value.trim();
      const ms = new Date(dtInput.value).getTime();
      if (!title || !Number.isFinite(ms)) {
        showToast(isEn ? "Enter title and valid time." : "أدخل عنوان التذكير ووقتاً صحيحاً.");
        return;
      }
      addBtn.disabled = true;
      try {
        await createReminder({
          myProfile,
          conversationId: conv?.id || "",
          conversationTitle: conv?.groupTitle || "",
          title,
          details: detailsInput.value.trim(),
          scheduledTimeMillis: ms
        });
        titleInput.value = "";
        detailsInput.value = "";
        showToast(isEn ? "Reminder saved!" : "تم حفظ التذكير!");
      } catch {
        showToast(isEn ? "Could not save reminder." : "تعذر حفظ التذكير.");
      } finally {
        addBtn.disabled = false;
      }
    }
  });

  const unsub = subscribeReminders(myProfile.userId, (items) => {
    clear(listWrap);
    if (!items.length) {
      listWrap.appendChild(el("div", { class: "info-box", text: isEn ? "No reminders yet." : "لا توجد تذكيرات حالياً." }));
      return;
    }
    for (const r of items) {
      const when = r.scheduledTimeMillis
        ? new Date(r.scheduledTimeMillis).toLocaleString(lang === "ar" ? "ar-EG" : "en-US")
        : "";
      listWrap.appendChild(el("div", { class: `prod-card${r.isCompleted ? " is-done" : ""}` },
        el("div", { class: "prod-card-top" },
          el("button", {
            type: "button",
            class: "prod-check-btn",
            onclick: () => toggleReminderDone(r.id, !r.isCompleted)
          },
          svgIcon(r.isCompleted ? "checks" : "clock", { size: 16 }),
          el("span", { style: { fontWeight: "700", textDecoration: r.isCompleted ? "line-through" : "none" }, text: r.title || "" })),
          el("button", {
            type: "button",
            class: "icon-btn",
            style: { width: "32px", height: "32px", minWidth: "32px", minHeight: "32px", color: "var(--danger)" },
            "aria-label": isEn ? "Delete" : "حذف",
            onclick: () => deleteReminder(r.id)
          }, svgIcon("trash", { size: 15 }))
        ),
        r.details ? el("div", { class: "prod-card-body", text: r.details }) : null,
        el("div", { class: "prod-card-meta", text: `⏰ ${when}` })
      ));
    }
  });

  attachModalCleanup(() => unsub());

  openModal({
    title: isEn ? "Smart Reminders" : "التذكيرات الذكية",
    bodyNodes: [
      el("div", { class: "prod-form" }, titleInput, detailsInput, dtInput, addBtn),
      el("div", { class: "section-label", text: isEn ? "Your Reminders" : "تذكيراتك" }),
      listWrap
    ]
  });
}

export function openGroupPollsModal({ isEn = false, conv, myProfile }) {
  const uid = myProfile.userId;
  const isAdmin = (conv.adminIds || []).includes(uid) || conv.createdBy === uid;
  const listWrap = el("div", { class: "prod-list" });
  const qInput = el("input", { type: "text", class: "input", placeholder: isEn ? "Poll question..." : "سؤال الاستطلاع..." });
  const optInputs = [
    el("input", { type: "text", class: "input", placeholder: isEn ? "Option 1" : "الخيار 1" }),
    el("input", { type: "text", class: "input", placeholder: isEn ? "Option 2" : "الخيار 2" })
  ];
  const optsWrap = el("div", { style: { display: "flex", flexDirection: "column", gap: "6px" } }, ...optInputs);
  const multiChk = el("input", { type: "checkbox" });
  const quizChk = el("input", { type: "checkbox" });
  const correctSel = el("select", { class: "input hidden" });
  const explainInput = el("input", { type: "text", class: "input hidden", placeholder: isEn ? "Explanation (optional)" : "شرح الإجابة الصحيحة (اختياري)" });

  const refreshCorrectOptions = () => {
    clear(correctSel);
    optInputs.forEach((inp, idx) => {
      correctSel.appendChild(el("option", { value: String(idx), text: inp.value.trim() || `${isEn ? "Option" : "خيار"} ${idx + 1}` }));
    });
  };
  quizChk.addEventListener("change", () => {
    const on = quizChk.checked;
    multiChk.disabled = on;
    if (on) multiChk.checked = false;
    correctSel.classList.toggle("hidden", !on);
    explainInput.classList.toggle("hidden", !on);
    if (on) refreshCorrectOptions();
  });

  const addOptBtn = el("button", {
    type: "button",
    class: "btn btn-secondary btn-xs",
    text: isEn ? "+ Add option" : "+ إضافة خيار",
    onclick: () => {
      if (optInputs.length >= 6) return;
      const inp = el("input", { type: "text", class: "input", placeholder: `${isEn ? "Option" : "الخيار"} ${optInputs.length + 1}` });
      inp.addEventListener("input", refreshCorrectOptions);
      optInputs.push(inp);
      optsWrap.appendChild(inp);
      refreshCorrectOptions();
    }
  });
  optInputs.forEach((i) => i.addEventListener("input", refreshCorrectOptions));

  const createBtn = el("button", {
    type: "button",
    class: "btn btn-primary btn-full",
    text: isEn ? "Create Poll" : "نشر الاستطلاع",
    onclick: async () => {
      const question = qInput.value.trim();
      const options = optInputs.map((i) => i.value.trim()).filter(Boolean);
      if (!question || options.length < 2) {
        showToast(isEn ? "Enter a question and at least 2 options." : "أدخل السؤال وخيارين على الأقل.");
        return;
      }
      createBtn.disabled = true;
      try {
        await createGroupPoll({
          convId: conv.id,
          myProfile,
          question,
          options,
          allowMultipleAnswers: multiChk.checked,
          isQuiz: quizChk.checked,
          correctOptionIndex: quizChk.checked ? Number(correctSel.value || 0) : -1,
          quizExplanation: explainInput.value.trim()
        });
        qInput.value = "";
        optInputs.forEach((i) => { i.value = ""; });
        explainInput.value = "";
        showToast(isEn ? "Poll published!" : "تم نشر الاستطلاع!");
      } catch {
        showToast(isEn ? "Could not create poll." : "تعذر نشر الاستطلاع.");
      } finally {
        createBtn.disabled = false;
      }
    }
  });

  const unsub = subscribeGroupPolls(conv.id, (polls) => {
    clear(listWrap);
    if (!polls.length) {
      listWrap.appendChild(el("div", { class: "info-box", text: isEn ? "No polls in this group yet." : "لا توجد استطلاعات في هذه المجموعة بعد." }));
      return;
    }
    for (const poll of polls) {
      const votesMap = poll.votes || {};
      const uniqueVoters = new Set();
      Object.values(votesMap).forEach((arr) => {
        if (Array.isArray(arr)) arr.forEach((v) => uniqueVoters.add(v));
      });
      const totalVoters = uniqueVoters.size;
      const canClose = poll.creatorId === uid || isAdmin;

      const card = el("div", { class: "prod-card" },
        el("div", { class: "prod-card-top" },
          el("span", { style: { fontWeight: "700" }, text: `${poll.isQuiz ? "🧠 " : "📊 "}${poll.question}` }),
          el("span", { class: "prod-card-meta", text: poll.isClosed ? (isEn ? "Closed" : "مغلق") : `${totalVoters} ${isEn ? "votes" : "مصوّت"}` })
        )
      );

      (poll.options || []).forEach((optLabel, idx) => {
        const voters = Array.isArray(votesMap[String(idx)]) ? votesMap[String(idx)] : [];
        const pct = totalVoters > 0 ? Math.round((voters.length / totalVoters) * 100) : 0;
        const mine = voters.includes(uid);
        const isCorrect = poll.isQuiz && Number(poll.correctOptionIndex) === idx && (uniqueVoters.has(uid) || poll.isClosed);
        card.appendChild(el("button", {
          type: "button",
          class: `poll-bar-btn${mine ? " selected" : ""}${isCorrect ? " correct" : ""}`,
          disabled: Boolean(poll.isClosed),
          onclick: () => voteGroupPoll(conv.id, poll, uid, idx)
        },
        el("div", { class: "poll-bar-fill", style: { width: `${pct}%` } }),
        el("span", { class: "poll-bar-label", text: `${mine ? "✓ " : ""}${isCorrect ? "✅ " : ""}${optLabel}` }),
        el("span", { class: "poll-bar-pct", text: `${pct}% (${voters.length})` })));
      });

      if (poll.isQuiz && poll.quizExplanation && (uniqueVoters.has(uid) || poll.isClosed)) {
        card.appendChild(el("div", { class: "prod-card-meta", style: { marginTop: "4px" }, text: `💡 ${poll.quizExplanation}` }));
      }
      if (canClose) {
        card.appendChild(el("div", { style: { display: "flex", justifyContent: "flex-end", marginTop: "6px" } },
          el("button", {
            type: "button",
            class: "btn btn-secondary btn-xs",
            text: poll.isClosed ? (isEn ? "Reopen" : "إعادة فتح") : (isEn ? "Close Poll" : "إغلاق الاستطلاع"),
            onclick: () => closeGroupPoll(conv.id, poll.id, !poll.isClosed)
          })
        ));
      }
      listWrap.appendChild(card);
    }
  });

  attachModalCleanup(() => unsub());

  openModal({
    title: isEn ? "Group Polls & Quizzes" : "استطلاعات الرأي والمسابقات",
    bodyNodes: [
      el("div", { class: "prod-form" },
        qInput,
        optsWrap,
        el("div", { style: { display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" } },
          addOptBtn,
          el("label", { class: "prod-inline-toggle" }, multiChk, el("span", { text: isEn ? "Multiple" : "متعدد" })),
          el("label", { class: "prod-inline-toggle" }, quizChk, el("span", { text: isEn ? "Quiz" : "مسابقة" }))
        ),
        correctSel,
        explainInput,
        createBtn
      ),
      el("div", { class: "section-label", text: isEn ? "Active Polls" : "الاستطلاعات الحالية" }),
      listWrap
    ]
  });
}

export function openGroupEventsModal({ isEn = false, conv, myProfile, lang = "ar" }) {
  const uid = myProfile.userId;
  const isAdmin = (conv.adminIds || []).includes(uid) || conv.createdBy === uid;
  const listWrap = el("div", { class: "prod-list" });
  const titleInput = el("input", { type: "text", class: "input", placeholder: isEn ? "Event title..." : "عنوان الفعالية..." });
  const descInput = el("textarea", { class: "input", rows: 2, placeholder: isEn ? "Description (optional)..." : "وصف الفعالية (اختياري)..." });
  const locInput = el("input", { type: "text", class: "input", placeholder: isEn ? "Location or link..." : "المكان أو الرابط..." });
  const dtInput = el("input", {
    type: "datetime-local",
    class: "input",
    value: toLocalDateTimeInputValue(Date.now() + 24 * 60 * 60 * 1000)
  });

  const createBtn = el("button", {
    type: "button",
    class: "btn btn-primary btn-full",
    text: isEn ? "Create Event" : "إنشاء الفعالية",
    onclick: async () => {
      const title = titleInput.value.trim();
      const ms = new Date(dtInput.value).getTime();
      if (!title || !Number.isFinite(ms)) {
        showToast(isEn ? "Enter event title and valid date." : "أدخل عنوان الفعالية وتاريخاً صحيحاً.");
        return;
      }
      createBtn.disabled = true;
      try {
        await createGroupEvent({
          convId: conv.id,
          myProfile,
          title,
          description: descInput.value.trim(),
          eventTimeMillis: ms,
          locationOrLink: locInput.value.trim()
        });
        titleInput.value = "";
        descInput.value = "";
        locInput.value = "";
        showToast(isEn ? "Event created!" : "تم إنشاء الفعالية!");
      } catch {
        showToast(isEn ? "Could not create event." : "تعذر إنشاء الفعالية.");
      } finally {
        createBtn.disabled = false;
      }
    }
  });

  const unsub = subscribeGroupEvents(conv.id, (events) => {
    clear(listWrap);
    if (!events.length) {
      listWrap.appendChild(el("div", { class: "info-box", text: isEn ? "No upcoming events." : "لا توجد فعاليات قادمة بعد." }));
      return;
    }
    for (const evt of events) {
      const responses = evt.responses || {};
      const myResp = responses[uid] || "";
      const goingCnt = Object.values(responses).filter((v) => v === "going").length;
      const maybeCnt = Object.values(responses).filter((v) => v === "maybe").length;
      const notCnt = Object.values(responses).filter((v) => v === "not_going").length;
      const when = evt.eventTimeMillis
        ? new Date(evt.eventTimeMillis).toLocaleString(lang === "ar" ? "ar-EG" : "en-US")
        : `${evt.dateString || ""} ${evt.timeString || ""}`;
      const canDel = evt.creatorId === uid || isAdmin;

      listWrap.appendChild(el("div", { class: "prod-card" },
        el("div", { class: "prod-card-top" },
          el("span", { style: { fontWeight: "700" }, text: `📅 ${evt.title}` }),
          canDel
            ? el("button", {
                type: "button",
                class: "icon-btn",
                style: { width: "32px", height: "32px", minWidth: "32px", minHeight: "32px", color: "var(--danger)" },
                "aria-label": isEn ? "Delete" : "حذف",
                onclick: () => deleteGroupEvent(conv.id, evt.id)
              }, svgIcon("trash", { size: 15 }))
            : null
        ),
        el("div", { class: "prod-card-meta", text: `🕒 ${when}` }),
        evt.locationOrLink ? el("div", { class: "prod-card-meta", text: `📍 ${evt.locationOrLink}` }) : null,
        evt.description ? el("div", { class: "prod-card-body", text: evt.description }) : null,
        el("div", { class: "rsvp-row" },
          el("button", {
            type: "button",
            class: `chip${myResp === "going" ? " active" : ""}`,
            text: `${isEn ? "Going" : "سأحضر"} (${goingCnt})`,
            onclick: () => rsvpGroupEvent(conv.id, evt.id, uid, "going")
          }),
          el("button", {
            type: "button",
            class: `chip${myResp === "maybe" ? " active" : ""}`,
            text: `${isEn ? "Maybe" : "ربما"} (${maybeCnt})`,
            onclick: () => rsvpGroupEvent(conv.id, evt.id, uid, "maybe")
          }),
          el("button", {
            type: "button",
            class: `chip${myResp === "not_going" ? " active" : ""}`,
            text: `${isEn ? "Can't go" : "اعتذار"} (${notCnt})`,
            onclick: () => rsvpGroupEvent(conv.id, evt.id, uid, "not_going")
          })
        )
      ));
    }
  });

  attachModalCleanup(() => unsub());

  openModal({
    title: isEn ? "Group Events" : "الفعاليات والمواعيد",
    bodyNodes: [
      el("div", { class: "prod-form" }, titleInput, descInput, locInput, dtInput, createBtn),
      el("div", { class: "section-label", text: isEn ? "Upcoming Events" : "الفعاليات القادمة" }),
      listWrap
    ]
  });
}

export function openGroupTopicsModal({ isEn = false, conv, myProfile, activeTopicId = "", onSelectTopic }) {
  const uid = myProfile.userId;
  const isAdmin = (conv.adminIds || []).includes(uid) || conv.createdBy === uid;
  const listWrap = el("div", { class: "prod-list" });
  const titleInput = el("input", { type: "text", class: "input", maxlength: 80, placeholder: isEn ? "New topic title..." : "عنوان الموضوع الجديد..." });
  const emojiInput = el("input", { type: "text", class: "input", maxlength: 4, value: "💬", style: { width: "64px", textAlign: "center", fontSize: "20px" } });

  const createBtn = el("button", {
    type: "button",
    class: "btn btn-primary",
    text: isEn ? "Create Topic" : "إنشاء موضوع",
    onclick: async () => {
      const title = titleInput.value.trim();
      if (!title) {
        showToast(isEn ? "Enter topic title." : "أدخل عنوان الموضوع.");
        return;
      }
      createBtn.disabled = true;
      try {
        await createGroupTopic({ convId: conv.id, myProfile, title, iconEmoji: emojiInput.value.trim() || "💬" });
        titleInput.value = "";
        showToast(isEn ? "Topic created!" : "تم إنشاء الموضوع!");
      } catch {
        showToast(isEn ? "Could not create topic." : "تعذر إنشاء الموضوع.");
      } finally {
        createBtn.disabled = false;
      }
    }
  });

  const unsub = subscribeGroupTopics(conv.id, (topics) => {
    clear(listWrap);
    listWrap.appendChild(el("button", {
      type: "button",
      class: `chip${!activeTopicId ? " active" : ""}`,
      style: { alignSelf: "flex-start" },
      text: isEn ? "All Messages" : "جميع الرسائل",
      onclick: () => {
        onSelectTopic?.("");
        closeModal();
      }
    }));
    if (!topics.length) {
      listWrap.appendChild(el("div", { class: "info-box", text: isEn ? "No topics yet. Create one to organize group discussions." : "لا توجد مواضيع بعد. أنشئ موضوعاً لتنظيم نقاشات المجموعة." }));
      return;
    }
    for (const topic of topics) {
      const canDel = isAdmin || topic.creatorId === uid;
      listWrap.appendChild(el("div", { class: "prod-card" },
        el("div", { class: "prod-card-top" },
          el("button", {
            type: "button",
            class: "prod-check-btn",
            onclick: () => {
              onSelectTopic?.(topic.id);
              closeModal();
            }
          },
          el("span", { style: { fontSize: "18px" }, text: topic.iconEmoji || "💬" }),
          el("span", { style: { fontWeight: "700", color: activeTopicId === topic.id ? "var(--accent)" : "var(--text-primary)" }, text: topic.title })),
          canDel
            ? el("button", {
                type: "button",
                class: "icon-btn",
                style: { width: "32px", height: "32px", minWidth: "32px", minHeight: "32px", color: "var(--danger)" },
                "aria-label": isEn ? "Delete" : "حذف",
                onclick: () => deleteGroupTopic(conv.id, topic.id)
              }, svgIcon("trash", { size: 15 }))
            : null
        ),
        topic.lastMessageText ? el("div", { class: "prod-card-meta", text: topic.lastMessageText }) : null
      ));
    }
  });

  attachModalCleanup(() => unsub());

  openModal({
    title: isEn ? "Group Topics" : "مواضيع المجموعة",
    bodyNodes: [
      el("div", { style: { display: "flex", gap: "8px", alignItems: "center", marginBottom: "12px" } }, emojiInput, titleInput, createBtn),
      listWrap
    ]
  });
}

export function openForwardMessageModal({ isEn = false, msg, conversations = [], myProfile, getDisplay }) {
  const list = el("div", { class: "prod-list" });
  const selectedIds = new Set();

  const sendBtn = el("button", {
    type: "button",
    class: "btn btn-primary btn-full",
    text: isEn ? "Forward" : "إعادة التوجيه",
    onclick: async () => {
      if (!selectedIds.size) {
        showToast(isEn ? "Select at least one chat." : "اختر محادثة واحدة على الأقل.");
        return;
      }
      sendBtn.disabled = true;
      try {
        for (const cid of selectedIds) {
          const target = conversations.find((c) => c.id === cid);
          if (!target) continue;
          await sendEncryptedMessage({
            conversation: target,
            myProfile,
            plainContent: msg.plainText || "",
            messageType: msg.messageType || "text",
            fileName: msg.fileName || null,
            fileSize: msg.fileSize || null,
            caption: msg.caption || null
          });
        }
        closeModal();
        showToast(isEn ? `Forwarded to ${selectedIds.size} chat(s).` : `تمت إعادة التوجيه إلى ${selectedIds.size} محادثة.`);
      } catch {
        showToast(isEn ? "Could not forward message." : "تعذر إعادة توجيه الرسالة.");
      } finally {
        sendBtn.disabled = false;
      }
    }
  });

  for (const conv of conversations) {
    const disp = getDisplay(conv);
    const chk = el("input", { type: "checkbox" });
    chk.addEventListener("change", () => {
      if (chk.checked) selectedIds.add(conv.id);
      else selectedIds.delete(conv.id);
    });
    list.appendChild(el("label", { class: "member-checkbox" },
      chk,
      el("span", { style: { fontWeight: "600" }, text: disp.title })
    ));
  }

  openModal({
    title: isEn ? "Forward Message" : "إعادة توجيه الرسالة",
    bodyNodes: [list],
    footerNodes: [sendBtn]
  });
}
