
(() => {
    "use strict";

    /* =========================================
       CONFIGURATION
    ========================================= */

    const $ = (id) => document.getElementById(id);

    const workspace = document.querySelector(".am-workspace");

    const CHANNELS = {
        whatsapp: "WhatsApp",
        sms: "SMS",
        email: "Email",
        all: "All available channels"
    };

    const COLORS = ["blue", "green", "purple", "orange", "rose"];

    let activeConversationId = null;
    let activeFilter = "all";
    let selectedAttachment = null;

    /* =========================================
       PROTOTYPE DATA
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
       HELPERS
    ========================================= */

    function escapeHTML(value) {
        return String(value ?? "").replace(/[&<>"']/g, (char) => ({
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

    function showToast(message, type = "success") {
        const container = $("adminToastContainer");
        if (!container) return;

        const toast = document.createElement("div");
        toast.className = `am-toast ${type}`;
        toast.textContent = message;

        container.appendChild(toast);

        window.setTimeout(() => {
            toast.remove();
        }, 3500);
    }

    function getConversation(id) {
        return conversations.find((conversation) => conversation.id === id);
    }

    function getLastMessage(conversation) {
        return conversation.messages[conversation.messages.length - 1];
    }

    function getPreview(conversation) {
        const last = getLastMessage(conversation);

        if (!last) return "No messages yet.";

        return last.attachment
            ? `Attachment: ${last.attachment}`
            : last.text;
    }

    function getInitials(name) {
        return name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((part) => part.charAt(0).toUpperCase())
            .join("");
    }

    function createId(prefix) {
        return `${prefix}-${crypto.randomUUID()}`;
    }

    /* =========================================
       CONVERSATION LIST
    ========================================= */

    function renderConversations() {
        const list = $("conversationList");
        const search = $("conversationSearch").value.trim().toLowerCase();

        let filtered = conversations.filter((conversation) => {
            const matchesSearch =
                conversation.name.toLowerCase().includes(search) ||
                getPreview(conversation).toLowerCase().includes(search);

            let matchesFilter = true;

            if (activeFilter === "unread") {
                matchesFilter = conversation.unread > 0;
            }

            if (activeFilter === "patients") {
                matchesFilter = conversation.type === "patient";
            }

            if (activeFilter === "groups") {
                matchesFilter = conversation.type === "group";
            }

            if (activeFilter === "staff") {
                matchesFilter = conversation.type === "staff";
            }

            return matchesSearch && matchesFilter;
        });

        $("conversationCount").textContent = conversations.length;

        if (!filtered.length) {
            list.innerHTML = `
                <div class="am-empty-list">
                    <h3>No conversations found</h3>
                    <p>Try another search or filter.</p>
                </div>
            `;
            return;
        }

        list.innerHTML = filtered.map((conversation) => {
            const active = conversation.id === activeConversationId;
            const last = getLastMessage(conversation);

            return `
                <button
                    type="button"
                    class="am-conversation ${active ? "active" : ""}"
                    data-conversation-id="${escapeHTML(conversation.id)}"
                >
                    <div class="am-avatar" data-color="${escapeHTML(conversation.color)}">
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

    /* =========================================
       OPEN CONVERSATION
    ========================================= */

    function openConversation(id) {
        const conversation = getConversation(id);
        if (!conversation) return;

        activeConversationId = id;
        conversation.unread = 0;

        $("chatWelcomeState").classList.add("hidden");
        $("activeChat").classList.remove("hidden");

        workspace.classList.add("am-chat-open");

        $("chatContactName").textContent = conversation.name;
        $("chatContactInfo").textContent = conversation.subtitle;

        $("chatContactAvatar").textContent = conversation.initials;
        $("chatContactAvatar").dataset.color = conversation.color;

        $("messageChannel").value = conversation.channel;

        updateChannelLabel();
        renderMessages(conversation);
        renderConversations();
        renderDetails(conversation);
    }

    /* =========================================
       MESSAGE DISPLAY
    ========================================= */

    function renderMessages(conversation) {
        const area = $("chatMessages");

        area.innerHTML = `
            <div class="am-date-divider">
                <span>Today</span>
            </div>
        `;

        conversation.messages.forEach((message) => {
            const row = document.createElement("div");
            row.className = `am-message-row ${message.direction}`;

            const bubble = document.createElement("div");
            bubble.className = "am-message-bubble";

            if (conversation.type === "group" &&
                message.direction === "incoming") {
                const sender = document.createElement("div");
                sender.className = "am-message-sender";
                sender.textContent = message.sender;
                bubble.appendChild(sender);
            }

            if (message.attachment) {
                const attachment = document.createElement("div");
                attachment.className = "am-message-attachment";
                attachment.textContent = `Attached: ${message.attachment}`;
                bubble.appendChild(attachment);
            }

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
                status.title = message.status || "Local prototype message";
                meta.appendChild(status);
            }

            bubble.appendChild(meta);
            row.appendChild(bubble);
            area.appendChild(row);
        });

        area.scrollTop = area.scrollHeight;
    }

    /* =========================================
       SEND MESSAGE
    ========================================= */

    function sendMessage(event) {
        event.preventDefault();

        const conversation = getConversation(activeConversationId);
        const input = $("messageInput");

        if (!conversation) {
            showToast("Select a conversation first.", "error");
            return;
        }

        const messageText = input.value.trim();

        if (!messageText && !selectedAttachment) {
            return;
        }

        const message = {
            id: createId("message"),
            direction: "outgoing",
            sender: "Pweb Founder",
            text: messageText,
            attachment: selectedAttachment?.name || null,
            time: getTime(),
            status: "Local"
        };

        conversation.messages.push(message);
        conversation.updated = message.time;
        conversation.channel = $("messageChannel").value;

        input.value = "";
        input.style.height = "auto";

        clearAttachment();

        renderMessages(conversation);
        renderConversations();

        showToast("Message added to the local conversation.");

        // No external message is sent in this frontend prototype.
    }

    /* =========================================
       CHANNEL SELECTOR
    ========================================= */

    function updateChannelLabel() {
        const channel = $("messageChannel").value;

        $("composerChannelLabel").textContent =
            `${CHANNELS[channel]} message`;
    }

    function changeChannel() {
        const conversation = getConversation(activeConversationId);
        if (!conversation) return;

        const channel = $("messageChannel").value;

        if (channel !== "all" && !conversation.channels.includes(channel)) {
            conversation.channels.push(channel);
        }

        conversation.channel = channel;
        updateChannelLabel();

        showToast(`Selected ${CHANNELS[channel]} for this conversation.`);
    }

    /* =========================================
       ATTACHMENTS
    ========================================= */

    function clearAttachment() {
        selectedAttachment = null;
        $("messageAttachment").value = "";

        $("attachmentPreview").classList.add("hidden");
        $("attachmentName").textContent = "";
    }

    function selectAttachment(event) {
        const file = event.target.files?.[0];
        if (!file) return;

        const MAX_FILE_SIZE = 10 * 1024 * 1024;

        if (file.size > MAX_FILE_SIZE) {
            clearAttachment();
            showToast("File must be 10 MB or smaller.", "error");
            return;
        }

        selectedAttachment = file;

        $("attachmentName").textContent =
            `${file.name} (${(file.size / 1024 / 1024).toFixed(2)} MB)`;

        $("attachmentPreview").classList.remove("hidden");
    }

    /* =========================================
       NEW CONVERSATION
    ========================================= */

    function openNewMessageModal() {
        $("newMessageModal").classList.remove("hidden");
        $("recipientSearch").focus();
    }

    function closeNewMessageModal() {
        $("newMessageModal").classList.add("hidden");
        $("newConversationForm").reset();
        updateRecipientFields();
    }

    function updateRecipientFields() {
        const type = $("recipientType").value;
        const isGroup = type === "group";

        $("groupDescriptionField").classList.toggle("hidden", !isGroup);

        $("recipientLabel").textContent = isGroup
            ? "Group name"
            : "Recipient name";

        $("recipientSearch").placeholder = isGroup
            ? "Enter group name..."
            : "Enter recipient name...";
    }

    function createConversation(event) {
        event.preventDefault();

        const type = $("recipientType").value;
        const name = $("recipientSearch").value.trim();
        const channel = $("initialChannel").value;

        if (!name) {
            showToast("Enter a conversation name.", "error");
            return;
        }

        if (conversations.some(
            (conversation) =>
                conversation.name.toLowerCase() === name.toLowerCase() &&
                conversation.type === (type === "specialist" ? "staff" : type)
        )) {
            showToast("A conversation with this name already exists.", "error");
            return;
        }

        const conversation = {
            id: createId("conversation"),
            name,
            initials: getInitials(name),
            type: type === "specialist" ? "staff" : type,
            subtitle: type === "patient"
                ? "Patient"
                : type === "specialist"
                    ? "Specialist"
                    : "Group conversation",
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
       CONVERSATION DETAILS
    ========================================= */

    function renderDetails(conversation) {
        $("detailsAvatar").textContent = conversation.initials;
        $("detailsName").textContent = conversation.name;
        $("detailsType").textContent = conversation.subtitle;

        $("detailsCategory").textContent =
            conversation.type === "group"
                ? "Group conversation"
                : conversation.type === "patient"
                    ? "Patient communication"
                    : "Practice team";

        $("detailsChannels").textContent =
            conversation.channels.map((channel) => CHANNELS[channel]).join(", ");
    }

    function toggleDetails() {
        const panel = $("conversationDetails");
        panel.classList.toggle("hidden");
    }

    /* =========================================
       MOBILE NAVIGATION
    ========================================= */

    function showInbox() {
        workspace.classList.remove("am-chat-open");
    }

    /* =========================================
       EVENT LISTENERS
    ========================================= */

    $("conversationList").addEventListener("click", (event) => {
        const button = event.target.closest("[data-conversation-id]");
        if (!button) return;

        openConversation(button.dataset.conversationId);
    });

    $("conversationSearch").addEventListener("input", renderConversations);

    $("conversationFilters").addEventListener("click", (event) => {
        const button = event.target.closest("[data-filter]");
        if (!button) return;

        activeFilter = button.dataset.filter;

        document.querySelectorAll(".am-filters button").forEach((item) => {
            item.classList.toggle("active", item === button);
        });

        renderConversations();
    });

    $("messageForm").addEventListener("submit", sendMessage);

    $("messageChannel").addEventListener("change", changeChannel);

    $("messageInput").addEventListener("input", (event) => {
        const textarea = event.target;

        textarea.style.height = "auto";
        textarea.style.height = `${Math.min(textarea.scrollHeight, 110)}px`;
    });

    $("messageInput").addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            $("messageForm").requestSubmit();
        }
    });

    $("attachmentButton").addEventListener("click", () => {
        $("messageAttachment").click();
    });

    $("messageAttachment").addEventListener("change", selectAttachment);

    $("removeAttachment").addEventListener("click", clearAttachment);

    $("newMessageButton").addEventListener("click", openNewMessageModal);
    $("welcomeNewMessageButton").addEventListener("click", openNewMessageModal);

    $("closeMessageModal").addEventListener("click", closeNewMessageModal);
    $("cancelNewConversation").addEventListener("click", closeNewMessageModal);

    $("newMessageModal").addEventListener("click", (event) => {
        if (event.target === $("newMessageModal")) {
            closeNewMessageModal();
        }
    });

    $("newConversationForm").addEventListener("submit", createConversation);

    $("recipientType").addEventListener("change", updateRecipientFields);

    $("chatBackButton").addEventListener("click", showInbox);

    $("chatDetailsButton").addEventListener("click", toggleDetails);

    $("closeDetails").addEventListener("click", () => {
        $("conversationDetails").classList.add("hidden");
    });

    $("chatMoreButton").addEventListener("click", () => {
        showToast("Additional conversation actions will be added later.");
    });

    $("conversationOptionsButton").addEventListener("click", () => {
        showToast("Inbox options will be added later.");
    });

    $("mobileMenuButton")?.addEventListener("click", () => {
        $("adminSidebar")?.classList.toggle("open");
    });

    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
            closeNewMessageModal();
            $("conversationDetails").classList.add("hidden");
        }
    });

    /* =========================================
       INITIALIZATION
    ========================================= */

    function initialize() {
        updateRecipientFields();
        renderConversations();

        // Sample data is intentionally in-memory only.
        // Backend integration will replace this data source.
    }

    initialize();

})();
