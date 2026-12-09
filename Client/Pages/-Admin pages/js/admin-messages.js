import { supabase } from "./supabase-client.js";
(() => {
  "use strict";

  /* =========================================================
     PWEB MESSAGES — FRONTEND PROTOTYPE
     Uses the IDs and classes in admin-messages.html.
     Messages and attachments are local to this page only.
  ========================================================= */

  const $ = (id) => document.getElementById(id);
  let sessionRefreshPromise = null;
 

async function apiRequest(endpoint, options = {}) {
    const {
        data: { session },
        error: sessionError
    } = await supabase.auth.getSession();

    if (sessionError || !session) {
        throw new Error("Your session has expired. Please sign in again.");
    }

    let validSession = session;

    // Refresh the session if it expires within 60 seconds.
    if (
        validSession.expires_at &&
        validSession.expires_at * 1000 <= Date.now() + 60000
    ) {
        const { data, error } = await supabase.auth.refreshSession();

        if (error || !data.session) {
            throw new Error("Could not refresh your session. Please sign in again.");
        }

        validSession = data.session;
    }

    const headers = {
        ...options.headers,
        Authorization: `Bearer ${validSession.access_token}`
    };

    // Let the browser set the multipart boundary for FormData.
    if (!(options.body instanceof FormData)) {
        headers["Content-Type"] = "application/json";
    }

    const response = await fetch(`/api${endpoint}`, {
        ...options,
        headers
    });

    let result;

    try {
        result = await response.json();
    } catch {
        result = {};
    }

    if (!response.ok) {
        throw new Error(result.message || "The request failed.");
    }

    return result;
}


  const el = {
    workspace: $("am-workspace"),
    conversationList: $("amConversationList"),
    conversationSearch: $("amConversationSearch"),
    clearSearch: $("amClearSearch"),
    listEmpty: $("amListEmpty"),

    newChat: $("amNewChat"),
    welcomeNewChat: $("amWelcomeNewChat"),
    newDialog: $("amNewDialog"),
    closeNewDialog: $("amCloseNewDialog"),
    cancelNewDialog: $("amCancelNewDialog"),
    recipientSearch: $("amRecipientSearch"),
    recipientResults: $("amRecipientResults"),

    welcome: $("amWelcome"),
    activeChat: $("amActiveChat"),
    backToList: $("amBackToList"),
    chatAvatar: $("amChatAvatar"),
    chatName: $("amChatName"),
    chatSubtitle: $("amChatSubtitle"),
    searchChat: $("amSearchChat"),
    chatInfo: $("amChatInfo"),
    channel: $("amChannel"),

    messageArea: $("amMessageArea"),
    messageList: $("amMessageList"),
    messageInput: $("amMessageInput"),
    sendMessage: $("amSendMessage"),
    characterCount: $("amCharacterCount"),

    attachmentToggle: $("amAttachmentToggle"),
    attachmentMenu: $("amAttachmentMenu"),
    imageInput: $("amImageInput"),
    documentInput: $("amDocumentInput"),
    fileInput: $("amFileInput"),
    attachmentPreview: $("amAttachmentPreview"),
    attachmentItems: $("amAttachmentItems"),
    clearAttachments: $("amClearAttachments"),

    emojiToggle: $("amEmojiToggle"),
    emojiPicker: $("amEmojiPicker"),

    toast: $("toast")
  };

  const requiredIds = [
    "am-workspace",
    "amConversationList",
    "amMessageList"
  ];

  console.table(
    requiredIds.map((id) => ({
      id,
      found: Boolean(document.getElementById(id))
    }))
  );

  console.log("Current page:", window.location.href);
  console.log("Document state:", document.readyState);

  if (requiredIds.some((id) => !document.getElementById(id))) {
    console.error("Pweb Messages: required workspace elements were not found.");
    return;
  }

  const MAX_ATTACHMENTS = 5;
  const MAX_FILE_SIZE = 10 * 1024 * 1024;
  const MAX_MESSAGE_LENGTH = 10000;

  let conversations = [];
  let recipients = [];

  let isLoadingConversations = false;
  let activeConversationId = null;
  let activeFilter = "all";
  let activeRecipientFilter = "all";
  let pendingAttachments = [];
  let toastTimeout = null;

  let draftSaveTimeout = null;
  let draftSaveVersion = 0;

  const saveDraft = async (conversation, body) => {
    if (!conversation) return;

    const text = body.trim();

    // Empty drafts are deleted.
    if (!text) {
      try {
        await apiRequest(`/messages/${conversation.id}/draft`, {
          method: "DELETE"
        });

        conversation.draft = null;
        renderConversations();
      } catch (error) {
        console.error("Delete draft error:", error);
      }

      return;
    }

    const version = ++draftSaveVersion;

    try {
      const result = await apiRequest(
        `/messages/${conversation.id}/draft`,
        {
          method: "PUT",
          body: JSON.stringify({ body: text })
        }
      );

      // Ignore outdated responses.
      if (version !== draftSaveVersion) return;

      conversation.draft = result.draft;
      renderConversations();

    } catch (error) {
      console.error("Save draft error:", error);
    }
  };

  const scheduleDraftSave = () => {
    const conversation = getActiveConversation();

    if (!conversation) return;

    clearTimeout(draftSaveTimeout);

    const body = el.messageInput.value;

    draftSaveTimeout = setTimeout(() => {
      saveDraft(conversation, body);
    }, 700);
  };

  /* =========================================================
     HELPERS
  ========================================================= */

  const escapeHTML = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;"
    })[character]);

  const createId = () =>
    `message-${Date.now()}-${Math.random().toString(16).slice(2)}`;

  const getInitials = (name) =>
    String(name || "")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] || "")
      .join("")
      .toUpperCase();

  const getActiveConversation = () =>
    conversations.find((conversation) =>
      conversation.id === activeConversationId
    );

  const getLastMessage = (conversation) =>
    conversation.messages[conversation.messages.length - 1] || null;

  const getPreview = (conversation) => {
    if (conversation.draft?.body) {
      return `Draft: ${conversation.draft.body}`;
    }

    const message = getLastMessage(conversation);

    if (!message) return "No messages yet";

    if (message.text) return message.text;

    if (message.attachments?.length) {
      return message.attachments.length === 1
        ? "Attachment"
        : `${message.attachments.length} attachments`;
    }

    return "No messages yet";
  };

  const getLastMessageTime = (conversation) => {
    const message = getLastMessage(conversation);
    return message?.time || "";
  };

  const showToast = (message) => {
    if (!el.toast) return;

    el.toast.textContent = message;
    el.toast.classList.add("show");

    clearTimeout(toastTimeout);

    toastTimeout = setTimeout(() => {
      el.toast.classList.remove("show");
    }, 2800);
  };

  const closeFloatingMenus = () => {
    el.attachmentMenu.hidden = true;
    el.emojiPicker.hidden = true;

    el.attachmentToggle.setAttribute("aria-expanded", "false");
    el.emojiToggle.setAttribute("aria-expanded", "false");
  };

  const formatFileSize = (bytes) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const isImage = (file) =>
    file.type.startsWith("image/");

  /* =========================================================
     CONVERSATION LIST
  ========================================================= */


  async function loadConversations() {
    if (isLoadingConversations) return;

    isLoadingConversations = true;

    try {
      const { data: { session }, error } =
        await supabase.auth.getSession();

      if (error || !session) {
        throw new Error("Authentication session not found. Please log in again.");
      }

      const currentUserId = session.user.id;

      // Load conversations.
      const result = await apiRequest("/messages");

      // Load members and messages for each conversation.
      conversations = await Promise.all(
        (result.conversations || []).map(async conversation => {

          const [memberResult, messageResult, draftResult] = await Promise.all([
            apiRequest(`/messages/${conversation.id}/members`),
            apiRequest(`/messages/${conversation.id}/messages`),
            apiRequest(`/messages/${conversation.id}/draft`)
          ]);

          const members = memberResult.members || [];

          const otherMember = members.find(
            member => member.user_id !== currentUserId
          );

          const conversationName =
            conversation.conversation_type === "direct"
              ? otherMember?.display_name || "Unknown member"
              : conversation.name || "Group conversation";

          const messages = (messageResult.messages || []).map(message => ({
            id: message.id,
            text: message.body,
            time: new Date(message.created_at).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit"
            }),
            outgoing: message.sender_id === currentUserId,
            attachments: []
          }));

          return {
            id: conversation.id,
            type: conversation.conversation_type,
            group: conversation.conversation_type === "group",
            name: conversationName,
            createdAt: conversation.created_at,
            createdBy: conversation.created_by,
            members,
            messages,
            draft: draftResult.draft
          };
        })
      );

      renderConversations();

    } catch (error) {
      console.error("Load conversations error:", error);
      showToast(
        error.message || "Could not load conversations.",
        "error"
      );

    } finally {
      isLoadingConversations = false;
    }
  }


  const renderConversations = () => {
    const searchTerm = el.conversationSearch.value.trim().toLowerCase();

    let filtered = conversations.filter((conversation) => {
      const matchesSearch =
        conversation.name.toLowerCase().includes(searchTerm) ||
        getPreview(conversation).toLowerCase().includes(searchTerm);

      const matchesFilter =
        activeFilter === "all" ||
        (activeFilter === "unread" && conversation.unread > 0) ||
        (activeFilter === "groups" && conversation.group);

      return matchesSearch && matchesFilter;
    });

    filtered.sort((a, b) => {
      const aTime = getLastMessage(a)?.id || "";
      const bTime = getLastMessage(b)?.id || "";
      return bTime.localeCompare(aTime);
    });

    el.conversationList.innerHTML = "";

    if (!filtered.length) {
      el.conversationList.innerHTML = `
          <div class="am-list-empty">
            <div class="am-empty-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5z"></path>
              </svg>
            </div>
            <strong>No conversations found</strong>
            <p>Try another search or choose a different filter.</p>
          </div>
        `;
      return;
    }

    filtered.forEach((conversation) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "am-conversation";
      button.dataset.conversationId = conversation.id;
      button.setAttribute(
        "aria-label",
        `Open conversation with ${conversation.name}`
      );

      if (conversation.id === activeConversationId) {
        button.classList.add("is-selected");
        button.setAttribute("aria-current", "true");
      }

      const unreadMarkup = conversation.unread
        ? `<span class="am-unread-count">${conversation.unread}</span>`
        : "";

      button.innerHTML = `
          <span class="am-avatar" aria-hidden="true">
            ${escapeHTML(conversation.initials || getInitials(conversation.name))}
          </span>
  
          <span class="am-conversation-content">
            <span class="am-conversation-top">
              <span class="am-conversation-name">
                ${escapeHTML(conversation.name)}
              </span>
              <span class="am-conversation-time">
                ${escapeHTML(getLastMessageTime(conversation))}
              </span>
            </span>
  
            <span class="am-conversation-bottom">
              <span class="am-conversation-preview">
                ${escapeHTML(getPreview(conversation))}
              </span>
              ${unreadMarkup}
            </span>
          </span>
        `;

      el.conversationList.appendChild(button);
    });
  };

  const setActiveFilter = (filter) => {
    activeFilter = filter;

    document.querySelectorAll(".am-filter").forEach((button) => {
      const selected = button.dataset.filter === filter;

      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-pressed", String(selected));
    });

    renderConversations();
  };

  /* =========================================================
     OPEN AND CLOSE CONVERSATIONS
  ========================================================= */

  const openConversation = async (conversationId) => {
    const conversation = conversations.find(
      (item) => item.id === conversationId
    );

    if (!conversation) {
      console.warn("Pweb Messages: conversation not found:", conversationId);
      return;
    }

    activeConversationId = conversation.id;
    conversation.unread = 0;

    el.welcome.hidden = true;
    el.activeChat.hidden = false;

    el.chatName.textContent = conversation.name;
    el.chatSubtitle.textContent = conversation.subtitle || conversation.type;
    el.chatAvatar.textContent =
      conversation.initials || getInitials(conversation.name);

    el.channel.value = conversation.channel || "pweb";

    el.workspace.classList.add("is-chat-open");

    renderConversations();

    try {
      const [result, draftResult] = await Promise.all([
    apiRequest(`/messages/${conversation.id}/messages`),
    apiRequest(`/messages/${conversation.id}/draft`)
]);

      const { data: { session } } = await supabase.auth.getSession();
      const currentUserId = session?.user?.id;

      conversation.messages = (result.messages || []).map((message) => ({
        id: message.id,
        text: message.body,
        time: new Date(message.created_at).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit"
        }),
        outgoing: message.sender_id === currentUserId,
        attachments: []
      }));

      // Only render if this conversation is still open.
      if (activeConversationId === conversation.id) {
    conversation.draft = draftResult.draft;

    el.messageInput.value = conversation.draft?.body || "";

    renderMessages(conversation);
    renderConversations();
    updateComposer();
}

    } catch (error) {
      console.error("Pweb Messages: failed to load messages:", error);
      showToast("Could not load messages. Please try again.", "error");
    }

    closeFloatingMenus();
    updateComposer();

    el.messageInput.focus({ preventScroll: true });
  };

  const returnToConversationList = () => {
    el.workspace.classList.remove("is-chat-open");
    closeFloatingMenus();
  };


  /* =========================================================
     MESSAGE HISTORY
  ========================================================= */

  const renderMessages = (conversation) => {
    el.messageList.innerHTML = "";

    conversation.messages.forEach((message) => {
      const row = document.createElement("div");

      row.className = `am-message-row ${message.outgoing ? "is-outgoing" : "is-incoming"
        }`;

      const bubble = document.createElement("div");
      bubble.className = "am-message-bubble";

      (message.attachments || []).forEach((attachment) => {
        const attachmentNode = document.createElement("div");
        attachmentNode.className = "am-message-attachment";

        if (attachment.isImage && attachment.previewUrl) {
          const image = document.createElement("img");
          image.className = "am-message-image";
          image.src = attachment.previewUrl;
          image.alt = attachment.name;
          image.loading = "lazy";
          bubble.appendChild(image);
        } else {
          attachmentNode.innerHTML = `
                    <span class="am-message-attachment-icon">▤</span>
                    <span class="am-message-attachment-info">
                        <strong>${escapeHTML(attachment.name)}</strong>
                        <span>${escapeHTML(attachment.size)}</span>
                    </span>
                `;
          bubble.appendChild(attachmentNode);
        }
      });

      if (message.text) {
        const text = document.createElement("div");
        text.className = "am-message-text";
        text.textContent = message.text;
        bubble.appendChild(text);
      }

      const meta = document.createElement("div");
      meta.className = "am-message-meta";

      const time = document.createElement("span");
      time.textContent = message.time || "";
      meta.appendChild(time);

      if (message.outgoing) {
        const status = document.createElement("span");
        status.className = "am-message-status";

        if (message.status === "sending") {
          status.textContent = "Sending...";
        } else if (message.status === "retrying") {
          status.textContent = "Retrying...";
        } else if (message.status === "queued") {
          status.textContent = "Waiting for connection";
        } else if (message.status === "failed") {
          status.textContent = "Failed";
        } else {
          status.textContent = "✓";
        }

        meta.appendChild(status);

        if (
          message.status === "failed" ||
          message.status === "queued"
        ) {
          const retryButton = document.createElement("button");

          retryButton.type = "button";
          retryButton.className = "am-message-retry";
          retryButton.textContent = "Retry";
          retryButton.disabled = !navigator.onLine;

          retryButton.addEventListener("click", () => {
            retryMessage(conversation, message.id);
          });

          meta.appendChild(retryButton);
        }
      }

      bubble.appendChild(meta);
      row.appendChild(bubble);
      el.messageList.appendChild(row);
    });

    el.messageArea.scrollTop = el.messageArea.scrollHeight;
  };


  /* =========================================================
     RETRY FAILED OR QUEUED MESSAGES
  ========================================================= */

 
const retryMessage = async (conversation, messageId) => {
    const message = conversation.messages.find(
        item => item.id === messageId
    );

    if (
        !message ||
        !["failed", "queued"].includes(message.status)
    ) {
        return;
    }

    if (!navigator.onLine) {
        message.status = "queued";
        renderMessages(conversation);
        renderConversations();
        return;
    }

    message.status = "retrying";

    renderMessages(conversation);
    renderConversations();

    try {
        const result = await apiRequest(
            `/messages/${conversation.id}/messages`,
            {
                method: "POST",
                body: JSON.stringify({
                    body: message.text
                })
            }
        );

        const savedMessage = result.message;

        message.id = savedMessage.id;
        message.text = savedMessage.body;
        message.time = new Date(savedMessage.created_at).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit"
        });

        message.status = "sent";

        // Remove the saved draft after successful retry.
        try {
            await apiRequest(`/messages/${conversation.id}/draft`, {
                method: "DELETE"
            });

            conversation.draft = null;
        } catch (draftError) {
            console.error("Pweb Messages: draft deletion failed:", draftError);
        }

    } catch (error) {
console.error("Pweb Messages: retry failed:", {
    error,
    online: navigator.onLine,
    messageId: message.id,
    conversationId: conversation.id
});
       message.status =
    !navigator.onLine || error instanceof TypeError
        ? "queued"
        : "failed";

if (message.status === "queued") {
    showToast("Connection interrupted. Message is queued for retry.");
} else {
    showToast("Message could not be sent. Please try again.");
}

    } finally {
        renderMessages(conversation);
        renderConversations();
    }
};



  /* =========================================================
     MESSAGE COMPOSER
  ========================================================= */

  const updateComposer = () => {
    const text = el.messageInput.value;
    const hasContent = text.trim().length > 0 || pendingAttachments.length > 0;

    el.sendMessage.disabled = !hasContent;
    el.characterCount.textContent =
      `${text.length} / ${MAX_MESSAGE_LENGTH}`;

    el.messageInput.style.height = "auto";
    el.messageInput.style.height =
      `${Math.min(el.messageInput.scrollHeight, 130)}px`;
  };






  

const sendMessage = async () => {
    const conversation = getActiveConversation();

    if (!conversation) {
        showToast("Select a conversation first.");
        return;
    }

    const text = el.messageInput.value.trim();
    const hasAttachments = pendingAttachments.length > 0;

    if (!text && !hasAttachments) return;

    // Attachments cannot currently be queued offline.
    if (hasAttachments && !navigator.onLine) {
        showToast("Connect to the internet to send attachments.");
        return;
    }

    // Prevent a pending autosave from recreating the draft.
    clearTimeout(draftSaveTimeout);
    draftSaveVersion++;

    const temporaryId = `temp-${createId()}`;

    const message = {
        id: temporaryId,
        text,
        time: new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit"
        }),
        outgoing: true,
        attachments: hasAttachments
            ? pendingAttachments.map(attachment => ({ ...attachment }))
            : [],
        status: navigator.onLine ? "sending" : "queued"
    };

    conversation.messages.push(message);
    conversation.channel = el.channel.value;

    el.messageInput.value = "";

    renderMessages(conversation);
    renderConversations();
    updateComposer();
    el.messageInput.focus();

    // Keep text-only messages queued while offline.
    if (!navigator.onLine) return;

    try {
        let requestBody;

        if (hasAttachments) {
            requestBody = new FormData();

            requestBody.append("body", text);

            pendingAttachments.forEach(attachment => {
                requestBody.append(
                    "attachments",
                    attachment.file,
                    attachment.name
                );
            });
        } else {
            requestBody = JSON.stringify({ body: text });
        }

        const result = await apiRequest(
            `/messages/${conversation.id}/messages`,
            {
                method: "POST",
                body: requestBody
            }
        );

        const savedMessage = result.message;

        const index = conversation.messages.findIndex(
            item => item.id === temporaryId
        );

        if (index !== -1) {
            conversation.messages[index] = {
                ...message,
                id: savedMessage.id,
                text: savedMessage.body,
                time: new Date(savedMessage.created_at).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit"
                }),
                attachments: (result.attachments ?? []).map(attachment => ({
                    id: attachment.id,
                    name: attachment.original_filename,
                    size: formatFileSize(attachment.file_size_bytes),
                    sizeBytes: attachment.file_size_bytes,
                    mimeType: attachment.mime_type,
                    isImage: attachment.mime_type.startsWith("image/"),
                    previewUrl: null
                })),
                status: "sent"
            };
        }

        // Clear attachment previews only after successful delivery.
        if (hasAttachments) {
            pendingAttachments.forEach(attachment => {
                if (attachment.previewUrl) {
                    URL.revokeObjectURL(attachment.previewUrl);
                }
            });

            pendingAttachments.length = 0;
        }

        // Delete the saved draft after successful delivery.
        try {
            await apiRequest(`/messages/${conversation.id}/draft`, {
                method: "DELETE"
            });

            conversation.draft = null;
        } catch (draftError) {
            console.error(
                "Pweb Messages: draft deletion failed:",
                draftError
            );
        }

    } catch (error) {
        console.error("Pweb Messages: failed to send:", error);

        if (hasAttachments) {
            // Preserve files in the composer for another attempt.
            conversation.messages = conversation.messages.filter(
                item => item.id !== temporaryId
            );

            if (!el.messageInput.value.trim()) {
                el.messageInput.value = text;
            }

            showToast("Could not send attachments. They remain in the composer.");
        } else {
            message.status = navigator.onLine ? "failed" : "queued";

            if (message.status === "failed") {
                showToast("Message could not be sent. Please try again.");
            }
        }
    }

    renderMessages(conversation);
    renderConversations();
    updateComposer();
};






  /* =========================================================
     ATTACHMENTS
  ========================================================= */

  const addAttachments = (fileList) => {
    const files = Array.from(fileList || []);

    if (!files.length) return;

    for (const file of files) {
      if (pendingAttachments.length >= MAX_ATTACHMENTS) {
        showToast(`You can attach up to ${MAX_ATTACHMENTS} files.`);
        break;
      }

      if (file.size > MAX_FILE_SIZE) {
        showToast(`${file.name} exceeds the 10 MB file limit.`);
        continue;
      }

      const duplicate = pendingAttachments.some((item) =>
        item.name === file.name && item.sizeBytes === file.size
      );

      if (duplicate) continue;

      const imageFile = isImage(file);

      pendingAttachments.push({
        id: createId(),
        file,
        name: file.name,
        size: formatFileSize(file.size),
        sizeBytes: file.size,
        isImage: imageFile,
        previewUrl: imageFile ? URL.createObjectURL(file) : null
      });
    }

    renderAttachmentPreview();
    updateComposer();
  };

  const removeAttachment = (attachmentId) => {
    const attachment = pendingAttachments.find(
      (item) => item.id === attachmentId
    );

    if (attachment?.previewUrl) {
      URL.revokeObjectURL(attachment.previewUrl);
    }

    pendingAttachments = pendingAttachments.filter(
      (item) => item.id !== attachmentId
    );

    renderAttachmentPreview();
    updateComposer();
  };

  const clearAttachments = () => {
    pendingAttachments.forEach((attachment) => {
      if (attachment.previewUrl) {
        URL.revokeObjectURL(attachment.previewUrl);
      }
    });

    pendingAttachments = [];
    renderAttachmentPreview();
    updateComposer();
  };

  const renderAttachmentPreview = () => {
    el.attachmentItems.innerHTML = "";
    el.attachmentPreview.hidden = pendingAttachments.length === 0;

    pendingAttachments.forEach((attachment) => {
      const card = document.createElement("div");
      card.className = "am-attachment-card";

      if (attachment.isImage && attachment.previewUrl) {
        const image = document.createElement("img");
        image.src = attachment.previewUrl;
        image.alt = "";
        card.appendChild(image);
      } else {
        const icon = document.createElement("span");
        icon.className = "am-message-attachment-icon";
        icon.textContent = "▤";
        card.appendChild(icon);
      }

      const info = document.createElement("div");
      info.className = "am-attachment-card-info";
      info.innerHTML = `
          <strong>${escapeHTML(attachment.name)}</strong>
          <span>${escapeHTML(attachment.size)}</span>
        `;

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "am-attachment-remove";
      remove.dataset.removeAttachment = attachment.id;
      remove.setAttribute("aria-label", `Remove ${attachment.name}`);
      remove.textContent = "×";

      card.append(info, remove);
      el.attachmentItems.appendChild(card);
    });
  };

  /* =========================================================
     NEW CONVERSATION
  ========================================================= */

  const openNewConversationDialog = () => {
    closeFloatingMenus();

    if (!el.newDialog.open) {
      el.newDialog.showModal();
    }

    el.recipientSearch.value = "";
    renderRecipientResults("");
    el.recipientSearch.focus();
  };

  const closeNewConversationDialog = () => {
    if (el.newDialog.open) {
      el.newDialog.close();
    }
    activeRecipientFilter = "all";

    document.querySelectorAll(".am-recipient-filter").forEach((button) => {
      const selected = button.dataset.recipientFilter === "all";

      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
  };


  const renderRecipientResults = (searchValue) => {
    const search = searchValue.trim().toLowerCase();

    const matches = recipients.filter((recipient) => {
      const matchesSearch =
        recipient.name.toLowerCase().includes(search) ||
        recipient.type.toLowerCase().includes(search);

      let matchesFilter = true;

      if (activeRecipientFilter === "patients") {
        matchesFilter = recipient.type.toLowerCase() === "patient";
      }

      if (activeRecipientFilter === "staff") {
        matchesFilter = ["specialist", "practice staff", "staff"]
          .includes(recipient.type.toLowerCase());
      }

      if (activeRecipientFilter === "groups") {
        matchesFilter = recipient.group === true ||
          recipient.type.toLowerCase() === "group";
      }

      return matchesSearch && matchesFilter;
    });

    el.recipientResults.innerHTML = "";

    if (!matches.length) {
      const empty = document.createElement("p");
      empty.textContent = "No matching recipients found.";
      el.recipientResults.appendChild(empty);
      return;
    }

    matches.forEach((recipient) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "am-recipient-item";
      button.dataset.recipientId = recipient.id;

      button.innerHTML = `
        <span class="am-avatar" aria-hidden="true">
          ${escapeHTML(recipient.initials)}
        </span>
        <span>
          <strong>${escapeHTML(recipient.name)}</strong>
          <small>${escapeHTML(recipient.type)}</small>
        </span>
      `;

      el.recipientResults.appendChild(button);
    });
  };


  const startConversation = (recipientId) => {
    const recipient = recipients.find(
      (item) => item.id === recipientId
    );

    if (!recipient) return;

    let conversation = conversations.find((item) =>
      item.name === recipient.name
    );

    if (!conversation) {
      conversation = {
        id: createId(),
        name: recipient.name,
        type: recipient.group ? "group" : recipient.type.toLowerCase(),
        subtitle: recipient.group ? "Group" : recipient.type,
        initials: recipient.initials,
        unread: 0,
        group: Boolean(recipient.group),
        channel: "pweb",
        messages: []
      };

      conversations.unshift(conversation);
    }

    closeNewConversationDialog();
    openConversation(conversation.id);
  };

  /* =========================================================
     EVENT LISTENERS
  ========================================================= */

  // IMPORTANT: delegated click handler on the real HTML list element.
  // It continues working when the list is re-rendered.
  el.conversationList.addEventListener("click", (event) => {
    const conversationButton = event.target.closest(
      "button[data-conversation-id]"
    );

    if (!conversationButton || !el.conversationList.contains(conversationButton)) {
      return;
    }

    openConversation(conversationButton.dataset.conversationId);
  });

  document.querySelectorAll(".am-filter").forEach((button) => {
    button.addEventListener("click", () => {
      setActiveFilter(button.dataset.filter);
    });
  });

  el.conversationSearch.addEventListener("input", renderConversations);

  el.clearSearch.addEventListener("click", () => {
    el.conversationSearch.value = "";
    renderConversations();
    el.conversationSearch.focus();
  });

  el.newChat.addEventListener("click", openNewConversationDialog);
  el.welcomeNewChat.addEventListener("click", openNewConversationDialog);

  el.closeNewDialog.addEventListener("click", closeNewConversationDialog);
  el.cancelNewDialog.addEventListener("click", closeNewConversationDialog);

  el.newDialog.addEventListener("click", (event) => {
    if (event.target === el.newDialog) {
      closeNewConversationDialog();
    }
  });

  el.recipientSearch.addEventListener("input", () => {
    renderRecipientResults(el.recipientSearch.value);
  });

  el.recipientResults.addEventListener("click", (event) => {
    const recipientButton = event.target.closest(
      "button[data-recipient-id]"
    );

    if (!recipientButton) return;

    startConversation(recipientButton.dataset.recipientId);
  });
  document.querySelectorAll(".am-recipient-filter").forEach((button) => {
    button.addEventListener("click", () => {
      activeRecipientFilter = button.dataset.recipientFilter;

      document.querySelectorAll(".am-recipient-filter").forEach((filter) => {
        const selected =
          filter.dataset.recipientFilter === activeRecipientFilter;

        filter.classList.toggle("is-active", selected);
        filter.setAttribute("aria-pressed", String(selected));
      });

      renderRecipientResults(el.recipientSearch.value);
    });
  });
  el.backToList.addEventListener("click", returnToConversationList);

el.messageInput.addEventListener("input", () => {
    updateComposer();
    scheduleDraftSave();
});
  el.messageInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      sendMessage();
    }
  });

  el.sendMessage.addEventListener("click", sendMessage);

  el.channel.addEventListener("change", () => {
    const conversation = getActiveConversation();

    if (conversation) {
      conversation.channel = el.channel.value;
    }

    if (el.channel.value !== "pweb") {
      showToast("Channel selection is a preview. External delivery is not connected yet.");
    }
  });

  // Attachment menu
  el.attachmentToggle.addEventListener("click", () => {
    const opening = el.attachmentMenu.hidden;

    closeFloatingMenus();

    el.attachmentMenu.hidden = !opening;
    el.attachmentToggle.setAttribute("aria-expanded", String(opening));
  });

  el.attachmentMenu.addEventListener("click", (event) => {
    const button = event.target.closest("[data-attachment]");
    if (!button) return;

    const type = button.dataset.attachment;

    closeFloatingMenus();

    if (type === "image") el.imageInput.click();
    if (type === "document") el.documentInput.click();
    if (type === "file") el.fileInput.click();
  });

  el.imageInput.addEventListener("change", () => {
    addAttachments(el.imageInput.files);
    el.imageInput.value = "";
  });

  el.documentInput.addEventListener("change", () => {
    addAttachments(el.documentInput.files);
    el.documentInput.value = "";
  });

  el.fileInput.addEventListener("change", () => {
    addAttachments(el.fileInput.files);
    el.fileInput.value = "";
  });

  el.attachmentItems.addEventListener("click", (event) => {
    const button = event.target.closest("[data-remove-attachment]");
    if (!button) return;

    removeAttachment(button.dataset.removeAttachment);
  });

  el.clearAttachments.addEventListener("click", clearAttachments);

  // Emoji picker
  el.emojiToggle.addEventListener("click", () => {
    const opening = el.emojiPicker.hidden;

    closeFloatingMenus();

    el.emojiPicker.hidden = !opening;
    el.emojiToggle.setAttribute("aria-expanded", String(opening));
  });

  el.emojiPicker.addEventListener("click", (event) => {
    const button = event.target.closest("[data-emoji]");
    if (!button) return;

    const emoji = button.dataset.emoji;
    const input = el.messageInput;

    const start = input.selectionStart;
    const end = input.selectionEnd;

    input.value =
      input.value.slice(0, start) +
      emoji +
      input.value.slice(end);

    const cursor = start + emoji.length;

    input.focus();
    input.setSelectionRange(cursor, cursor);

    updateComposer();
    closeFloatingMenus();
  });

  // Search inside the currently open conversation.
  el.searchChat.addEventListener("click", () => {
    const conversation = getActiveConversation();
    if (!conversation) return;

    const term = window.prompt("Search messages in this conversation:");
    if (term === null || !term.trim()) return;

    const match = [...el.messageList.querySelectorAll(".am-message-row")]
      .find((row) => row.textContent.toLowerCase().includes(term.trim().toLowerCase()));

    if (match) {
      match.scrollIntoView({ behavior: "smooth", block: "center" });
      match.classList.add("am-search-match");

      setTimeout(() => {
        match.classList.remove("am-search-match");
      }, 1800);
    } else {
      showToast("No matching message found.");
    }
  });

  // Conversation information: placeholder until a real details panel exists.
  el.chatInfo.addEventListener("click", () => {
    const conversation = getActiveConversation();
    if (!conversation) return;

    showToast(
      `${conversation.name} · ${conversation.subtitle || conversation.type}`
    );
  });

  // Close floating menus when clicking elsewhere.
  document.addEventListener("click", (event) => {
    const insideAttachment =
      el.attachmentMenu.contains(event.target) ||
      el.attachmentToggle.contains(event.target);

    const insideEmoji =
      el.emojiPicker.contains(event.target) ||
      el.emojiToggle.contains(event.target);

    if (!insideAttachment && !insideEmoji) {
      closeFloatingMenus();
    }
  });

  // Escape closes floating menus.
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeFloatingMenus();
    }
  });

  /* =========================================================
     INITIALISE
  ========================================================= */

  const initialise = () => {
    // Mobile navigation
    const burger = document.querySelector(".adm-doc-nav .burger");
    const nav = document.getElementById("dw-nav-links");
    const docNav = document.querySelector(".adm-doc-nav");

    if (burger && nav && docNav) {
      burger.addEventListener("click", () => {
        const open = nav.classList.toggle("open");

        burger.classList.toggle("open", open);
        docNav.classList.toggle("open", open);

        burger.setAttribute("aria-expanded", String(open));
      });
    }

    loadConversations();
    updateComposer();

    el.welcome.hidden = false;
    el.activeChat.hidden = true;

    el.workspace.classList.remove("is-chat-open");

    console.info("Pweb Messages: initialised.");
  };
  window.addEventListener("online", () => {
    console.info("Pweb Messages: connection restored.");

    conversations.forEach(conversation => {
      conversation.messages
        .filter(message => message.status === "queued")
        .forEach(message => {
          retryMessage(conversation, message.id);
        });
    });
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialise, { once: true });
  } else {
    initialise();
  }

})();
