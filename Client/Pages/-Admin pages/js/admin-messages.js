
(() => {
    "use strict";

    /* =========================================
       1. CONFIGURATION
    ========================================= */

    const $ = (id) => document.getElementById(id);
    const workspace = () =>
        $("amWorkspace") || document.querySelector(".am-workspace");

    const CHANNELS = {
        whatsapp: "WhatsApp",
        sms: "SMS",
        email: "Email",
        all: "All available channels"
    };

    const COLORS = ["blue", "green", "purple", "orange", "rose"];

    let activeConversationId = null;
    let activeFilter = "all";
    let selectedAttachments = [];

    const MAX_FILE_SIZE = 10 * 1024 * 1024;
    const MAX_ATTACHMENTS = 5;

    /* =========================================
       2. PLACEHOLDER CONVERSATIONS
    ========================================= */

    let conversations = [
        {
            id: "c1",
            name: "John Matthews",
            initials: "JM",
            type: "patient",
            subtitle: "Patient",
            color: "blue",
            channel: "whatsapp",
            channels: ["whatsapp", "sms", "email"],
            unread: 2,
            updated: "10:42",
            messages: [
                {
                    id: "m1",
                    direction: "incoming",
                    sender: "John Matthews",
                    text: "Good morning. I wanted to ask about my upcoming appointment.",
                    time: "10:35"
                },
                {
                    id: "m2",
                    direction: "outgoing",
                    sender: "Pweb Founder",
                    text: "Good morning, John. How can we assist you?",
                    time: "10:38",
                    status: "Read"
                },
                {
                    id: "m3",
                    direction: "incoming",
                    sender: "John Matthews",
                    text: "Would it be possible to move my appointment to Friday?",
                    time: "10:42"
                }
            ]
        },
        {
            id: "c2",
            name: "Dr. Robert Williams",
            initials: "RW",
            type: "staff",
            subtitle: "Specialist",
            color: "green",
            channel: "email",
            channels: ["email", "whatsapp"],
            unread: 0,
            updated: "09:18",
            messages: [
                {
                    id: "m4",
                    direction: "incoming",
                    sender: "Dr. Robert Williams",
                    text: "I have received the patient report. Thank you.",
                    time: "09:18"
                }
            ]
        },
        {
            id: "c3",
            name: "Practice Team",
            initials: "PT",
            type: "group",
            subtitle: "Group conversation",
            color: "purple",
            channel: "whatsapp",
            channels: ["whatsapp"],
            unread: 0,
            updated: "Yesterday",
            messages: [
                {
                    id: "m5",
                    direction: "incoming",
                    sender: "Nurse Sarah",
                    text: "The staff meeting has been confirmed.",
                    time: "Yesterday"
                },
                {
                    id: "m6",
                    direction: "outgoing",
                    sender: "Pweb Founder",
                    text: "Thank you. Everyone has been informed.",
                    time: "Yesterday",
                    status: "Delivered"
                }
            ]
        },
        {
            id: "c4",
            name: "Sarah Johnson",
            initials: "SJ",
            type: "patient",
            subtitle: "Patient",
            color: "rose",
            channel: "sms",
            channels: ["sms", "email"],
            unread: 0,
            updated: "Yesterday",
            messages: [
                {
                    id: "m7",
                    direction: "incoming",
                    sender: "Sarah Johnson",
                    text: "Thank you for the confirmation.",
                    time: "Yesterday"
                }
            ]
        },
        {
            id: "c5",
            name: "Nurse Sarah",
            initials: "NS",
            type: "staff",
            subtitle: "Practice staff",
            color: "orange",
            channel: "whatsapp",
            channels: ["whatsapp", "sms"],
            unread: 1,
            updated: "Monday",
            messages: [
                {
                    id: "m8",
                    direction: "incoming",
                    sender: "Nurse Sarah",
                    text: "Could you please review the updated schedule?",
                    time: "Monday"
                }
            ]
        }
    ];

    /* =========================================
       3. HELPERS
    ========================================= */

    function escapeHTML(value) {
        return String(value ?? "").replace(/[&<>"']/g, char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#039;"
        })[char]);
    }

    function getTime() {
        return new Intl.DateTimeFormat("en-ZA", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: false
        }).format(new Date());
    }

    function createId(prefix) {
        return `${prefix}-${crypto.randomUUID()}`;
    }

    function getInitials(name) {
        return name.trim()
            .split(/\s+/)
            .slice(0, 2)
            .map(part => part.charAt(0).toUpperCase())
            .join("");
    }

    function getConversation(id) {
        return conversations.find(item => item.id === id);
    }

    function getLastMessage(conversation) {
        return conversation.messages.at(-1);
    }

    function getPreview(conversation) {
        const last = getLastMessage(conversation);

        if (!last) return "No messages yet.";

        const attachments = last.attachments ||
            (last.attachment ? [{ name: last.attachment }] : []);

        if (attachments.length) {
            return `Attachment: ${attachments.map(file => file.name).join(", ")}`;
        }

        return last.text || "No message content";
    }

    function showToast(message, type = "success") {
        const container = $("toast") || $("adminToastContainer");

        if (!container) {
            console.info(message);
            return;
        }

        const toast = document.createElement("div");
        toast.className = `am-toast ${type}`;
        toast.textContent = message;

        container.appendChild(toast);

        window.setTimeout(() => toast.remove(), 3500);
    }

    function setText(id, value) {
        const element = $(id);
        if (element) element.textContent = value;
    }

    function show(id) {
        $(id)?.classList.remove("hidden");
    }

    function hide(id) {
        $(id)?.classList.add("hidden");
    }

    function bind(id, event, callback) {
        $(id)?.addEventListener(event, callback);
    }

    /* =========================================
       4. CONVERSATION LIST
    ========================================= */

    function renderConversations() {
        const list = $("amConversationList");
        if (!list) return;

        const search = ($("amConversationSearch")?.value || "")
            .trim()
            .toLowerCase();

        const filtered = conversations.filter(conversation => {
            const matchesSearch =
                conversation.name.toLowerCase().includes(search) ||
                getPreview(conversation).toLowerCase().includes(search);

            let matchesFilter = true;

            if (activeFilter === "unread") {
                matchesFilter = conversation.unread > 0;
            }

            if (activeFilter === "groups") {
                matchesFilter = conversation.type === "group";
            }

            return matchesSearch && matchesFilter;
        });

        if (!filtered.length) {
            list.innerHTML = `
                <div class="am-empty-list">
                    <h3>No conversations found</h3>
                    <p>Try another search or filter.</p>
                </div>
            `;
        } else {
            list.innerHTML = filtered.map(conversation => {
                const active = conversation.id === activeConversationId;
                const last = getLastMessage(conversation);

                return `
                    <button
                        type="button"
                        class="am-conversation ${active ? "active" : ""}"
                        data-conversation-id="${escapeHTML(conversation.id)}"
                    >
                        <div class="am-avatar"
                             data-color="${escapeHTML(conversation.color)}">
                            ${escapeHTML(conversation.initials)}
                        </div>

                        <div class="am-conversation-content">
                            <div class="am-conversation-top">
                                <span class="am-conversation-name">
                                    ${escapeHTML(conversation.name)}
                                </span>
                                <span class="am-conversation-time">
                                    ${escapeHTML(conversation.updated)}
                                </span>
                            </div>

                            <div class="am-conversation-bottom">
                                <span class="am-conversation-preview">
                                    ${last?.direction === "outgoing" ? "You: " : ""}
                                    ${escapeHTML(getPreview(conversation))}
                                </span>

                                ${conversation.unread > 0 ? `
                                    <span class="am-unread-count">
                                        ${conversation.unread}
                                    </span>
                                ` : ""}
                            </div>

                            <div class="am-conversation-type">
                                ${escapeHTML(conversation.subtitle)}
                            </div>
                        </div>
                    </button>
                `;
            }).join("");
        }

        updateUnreadCount();
    }

    function updateUnreadCount() {
        const unread = conversations.reduce(
            (total, item) => total + item.unread,
            0
        );

        setText("amUnreadCount", unread);
        setText("amConversationCount", conversations.length);
    }

    /* =========================================
       5. OPEN CONVERSATION
    ========================================= */

    function openConversation(id) {
        const conversation = getConversation(id);
        if (!conversation) return;

        activeConversationId = id;
        conversation.unread = 0;

        hide("amWelcome");
        show("amActiveChat");

        workspace()?.classList.add("is-chat-open");

        setText("amChatName", conversation.name);
        setText("amChatSubtitle", conversation.subtitle);

        const avatar = $("amChatAvatar");

        if (avatar) {
            avatar.textContent = conversation.initials;
            avatar.dataset.color = conversation.color;
        }

        const channel = $("amChannel");

        if (channel) channel.value = conversation.channel;

        updateChannelLabel();
        renderMessages(conversation);
        renderConversations();
        renderDetails(conversation);
    }

    /* =========================================
       6. MESSAGE DISPLAY
    ========================================= */

    function renderMessages(conversation) {
        const area = $("amMessageList");
        if (!area) return;

        area.innerHTML = `
            <div class="am-date-divider">
                <span>Today</span>
            </div>
        `;

        conversation.messages.forEach(message => {
            const row = document.createElement("div");
            row.className = `am-message-row ${message.direction}`;

            const bubble = document.createElement("div");
            bubble.className = "am-message-bubble";

            if (
                conversation.type === "group" &&
                message.direction === "incoming"
            ) {
                const sender = document.createElement("div");
                sender.className = "am-message-sender";
                sender.textContent = message.sender;
                bubble.appendChild(sender);
            }

            const attachments = message.attachments ||
                (message.attachment ? [{ name: message.attachment }] : []);

            attachments.forEach(file => {
                const attachment = document.createElement("div");
                attachment.className = "am-message-attachment";
                attachment.textContent = `Attached: ${file.name}`;
                bubble.appendChild(attachment);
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
            time.textContent = message.time;
            meta.appendChild(time);

            if (message.direction === "outgoing") {
                const status = document.createElement("span");
                status.className = "am-message-status";
                status.textContent = message.status === "Read" ? "✓✓" : "✓";
                status.title = "Local prototype message";
                meta.appendChild(status);
            }

            bubble.appendChild(meta);
            row.appendChild(bubble);
            area.appendChild(row);
        });

        area.scrollTop = area.scrollHeight;
    }

    /* =========================================
       7. SEND MESSAGE
    ========================================= */

    function sendMessage(event) {
        event.preventDefault();

        const conversation = getConversation(activeConversationId);
        const input = $("amMessageInput");

        if (!conversation || !input) {
            showToast("Select a conversation first.", "error");
            return;
        }

        const messageText = input.value.trim();

        if (!messageText && selectedAttachments.length === 0) return;

        conversation.messages.push({
            id: createId("message"),
            direction: "outgoing",
            sender: "Pweb Founder",
            text: messageText,
            attachments: selectedAttachments.map(file => ({
                name: file.name,
                size: file.size,
                type: file.type
            })),
            time: getTime(),
            status: "Local"
        });

        conversation.updated = getTime();

        const channel = $("amChannel");
        if (channel) conversation.channel = channel.value;

        input.value = "";
        input.style.height = "auto";

        clearAttachments();

        renderMessages(conversation);
        renderConversations();

        showToast("Message added to the local prototype.");
    }

    /* =========================================
       8. CHANNEL SELECTOR
    ========================================= */

    function updateChannelLabel() {
        const channel = $("amChannel")?.value;
        if (!channel) return;

        setText("amChannelLabel", `${CHANNELS[channel]} message`);
    }

    function changeChannel() {
        const conversation = getConversation(activeConversationId);
        if (!conversation) return;

        const channel = $("amChannel").value;

        if (channel !== "all" && !conversation.channels.includes(channel)) {
            conversation.channels.push(channel);
        }

        conversation.channel = channel;
        updateChannelLabel();

        showToast(`Selected ${CHANNELS[channel]} for this conversation.`);
    }

    /* =========================================
       9. ATTACHMENTS
    ========================================= */

    function renderAttachmentPreview() {
        const preview = $("amAttachmentPreview");
        const items = $("amAttachmentItems");

        if (!preview || !items) return;

        if (!selectedAttachments.length) {
            preview.classList.add("hidden");
            items.innerHTML = "";
            return;
        }

        preview.classList.remove("hidden");

        items.innerHTML = selectedAttachments.map((file, index) => `
            <div class="am-attachment-item">
                <span>${escapeHTML(file.name)}</span>
                <button
                    type="button"
                    data-remove-attachment="${index}"
                    aria-label="Remove attachment"
                >×</button>
            </div>
        `).join("");
    }

    function selectAttachments(event) {
        const files = Array.from(event.target.files || []);

        for (const file of files) {
            if (file.size > MAX_FILE_SIZE) {
                showToast(`${file.name} exceeds the 10 MB limit.`, "error");
                continue;
            }

            if (selectedAttachments.length >= MAX_ATTACHMENTS) {
                showToast("You can attach up to 5 files.", "error");
                break;
            }

            const duplicate = selectedAttachments.some(existing =>
                existing.name === file.name &&
                existing.size === file.size
            );

            if (!duplicate) selectedAttachments.push(file);
        }

        event.target.value = "";
        renderAttachmentPreview();
    }

    function clearAttachments() {
        selectedAttachments = [];

        ["amImageInput", "amDocumentInput", "amFileInput"].forEach(id => {
            if ($(id)) $(id).value = "";
        });

        renderAttachmentPreview();
    }

    /* =========================================
       10. NEW CONVERSATION
    ========================================= */

    function openNewMessageModal() {
        show("amNewDialog");
        $("amRecipientSearch")?.focus();
    }

    function closeNewMessageModal() {
        hide("amNewDialog");

        if ($("amRecipientSearch")) {
            $("amRecipientSearch").value = "";
        }

        if ($("amRecipientResults")) {
            $("amRecipientResults").innerHTML = "";
        }
    }

    function createConversation(name, type, channel) {
        const normalizedType = type === "specialist" ? "staff" : type;

        const exists = conversations.some(conversation =>
            conversation.name.toLowerCase() === name.toLowerCase() &&
            conversation.type === normalizedType
        );

        if (exists) {
            showToast("A conversation with this name already exists.", "error");
            return;
        }

        const conversation = {
            id: createId("conversation"),
            name,
            initials: getInitials(name),
            type: normalizedType,
            subtitle: normalizedType === "patient"
                ? "Patient"
                : normalizedType === "group"
                    ? "Group conversation"
                    : type === "specialist"
                        ? "Specialist"
                        : "Practice staff",
            color: COLORS[conversations.length % COLORS.length],
            channel,
            channels: channel === "all"
                ? ["whatsapp", "sms", "email"]
                : [channel],
            unread: 0,
            updated: getTime(),
            messages: []
        };

        conversations.unshift(conversation);

        closeNewMessageModal();
        renderConversations();
        openConversation(conversation.id);

        showToast("Conversation created in the local prototype.");
    }

    /* =========================================
       11. CONVERSATION DETAILS
    ========================================= */

    function renderDetails(conversation) {
        const avatar = $("amDetailsAvatar");

        if (avatar) {
            avatar.textContent = conversation.initials;
            avatar.dataset.color = conversation.color;
        }

        setText("amDetailsName", conversation.name);
        setText("amDetailsType", conversation.subtitle);

        setText(
            "amDetailsCategory",
            conversation.type === "group"
                ? "Group conversation"
                : conversation.type === "patient"
                    ? "Patient communication"
                    : "Practice team"
        );

        setText(
            "amDetailsChannels",
            conversation.channels.map(channel => CHANNELS[channel]).join(", ")
        );
    }

    function toggleDetails() {
        $("amChatInfo")?.classList.toggle("hidden");
    }

    /* =========================================
       12. MOBILE NAVIGATION
    ========================================= */

    function showInbox() {
        workspace()?.classList.remove("is-chat-open");
    }

    /* =========================================
       13. EVENT LISTENERS
    ========================================= */

    function initializeEvents() {

        bind("amConversationList", "click", event => {
            const button = event.target.closest("[data-conversation-id]");
            if (!button) return;

            openConversation(button.dataset.conversationId);
        });

        bind("amConversationSearch", "input", renderConversations);

        bind("amClearSearch", "click", () => {
            const search = $("amConversationSearch");
            if (search) search.value = "";
            renderConversations();
        });

        document.querySelectorAll(".am-filter[data-filter]").forEach(button => {
            button.addEventListener("click", () => {
                activeFilter = button.dataset.filter;

                document.querySelectorAll(".am-filter").forEach(item => {
                    item.classList.toggle("active", item === button);
                });

                renderConversations();
            });
        });

        bind("amMessageForm", "submit", sendMessage);

        bind("amSendMessage", "click", () => {
            $("amMessageForm")?.requestSubmit();
        });

        bind("amMessageInput", "input", event => {
            const textarea = event.target;
            textarea.style.height = "auto";
            textarea.style.height = `${Math.min(textarea.scrollHeight, 110)}px`;
        });

        bind("amMessageInput", "keydown", event => {
            if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                $("amMessageForm")?.requestSubmit();
            }
        });

        bind("amChannel", "change", changeChannel);
        bind("amBackToList", "click", showInbox);
        bind("amChatInfo", "click", event => {
            if (event.target.closest("[data-close-details]")) {
                hide("amChatInfo");
            }
        });

        bind("amChatDetails", "click", toggleDetails);

        bind("amNewChat", "click", openNewMessageModal);
        bind("amWelcomeNewChat", "click", openNewMessageModal);

        bind("amCloseNewDialog", "click", closeNewMessageModal);
        bind("amCancelNewDialog", "click", closeNewMessageModal);

        bind("amNewDialog", "click", event => {
            if (event.target === $("amNewDialog")) {
                closeNewMessageModal();
            }
        });

        bind("amRecipientSearch", "input", event => {
            const name = event.target.value.trim();
            const results = $("amRecipientResults");

            if (!results) return;

            results.innerHTML = name
                ? `<button type="button"
                           data-create-recipient="${escapeHTML(name)}">
                       Start conversation with ${escapeHTML(name)}
                   </button>`
                : "";
        });

        bind("amRecipientResults", "click", event => {
            const button = event.target.closest("[data-create-recipient]");
            if (!button) return;

            const name = button.dataset.createRecipient;
            const channel = $("amInitialChannel")?.value || "whatsapp";
            const type = $("amRecipientType")?.value || "patient";

            createConversation(name, type, channel);
        });

        bind("amAttachmentToggle", "click", () => {
            $("amAttachmentMenu")?.classList.toggle("hidden");
        });

        bind("amImageInput", "change", selectAttachments);
        bind("amDocumentInput", "change", selectAttachments);
        bind("amFileInput", "change", selectAttachments);

        bind("amAttachmentItems", "click", event => {
            const button = event.target.closest("[data-remove-attachment]");
            if (!button) return;

            selectedAttachments.splice(
                Number(button.dataset.removeAttachment),
                1
            );

            renderAttachmentPreview();
        });

        bind("amClearAttachments", "click", clearAttachments);

        bind("amEmojiToggle", "click", () => {
            $("amEmojiPicker")?.classList.toggle("hidden");
        });

        bind("amEmojiPicker", "click", event => {
            const button = event.target.closest("[data-emoji]");
            if (!button) return;

            const input = $("amMessageInput");
            if (!input) return;

            const start = input.selectionStart;
            const end = input.selectionEnd;
            const emoji = button.dataset.emoji;

            input.value =
                input.value.slice(0, start) +
                emoji +
                input.value.slice(end);

            input.focus();
            input.selectionStart = input.selectionEnd =
                start + emoji.length;
        });

        document.addEventListener("click", event => {
            if (
                !$("amAttachmentToggle")?.contains(event.target) &&
                !$("amAttachmentMenu")?.contains(event.target)
            ) {
                hide("amAttachmentMenu");
            }
        });

        document.addEventListener("keydown", event => {
            if (event.key === "Escape") {
                closeNewMessageModal();
                hide("amEmojiPicker");
                hide("amAttachmentMenu");
            }
        });
    }

    /* =========================================
       14. INITIALIZATION
    ========================================= */

    function initialize() {
        if (!workspace()) {
            console.error(
                "Pweb Messages: workspace not found. Check the wrapper class in admin-messages.html."
            );
            return;
        }

        initializeEvents();
        renderConversations();

        console.info("Pweb Messages prototype initialized.");
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initialize, { once: true });
    } else {
        initialize();
    }

})();
