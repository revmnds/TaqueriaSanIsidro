/* Página pública para pedir: carrito, personalización de productos y envío del pedido (resources/views/pages/pedir.blade.php). */
document.addEventListener('alpine:init', () => {
    window.Alpine.data('orderPage', (catalog, store, limits) => ({
        catalog,
        store,
        lines: [],
        editor: null,
        editingLine: null,
        missingGroup: null,
        cart: false,
        sending: false,
        errors: {},
        telegramInit: '',
        form: { token: '', name: '', phone: '', service: 'togo', when: 'asap', pickup: '', address: '', references: '', notes: '', website: '' },
        slots: store.slots,

        init() {
            try {
                let saved = JSON.parse(localStorage.getItem('pedir:borrador') || 'null');
                // El borrador guarda nombre y teléfono: a los 30 días se descarta.
                if (saved && Date.now() - (saved.savedAt || 0) > 30 * 86400000) saved = null;
                if (saved) {
                    this.form = { ...this.form, ...saved.form, website: '' };
                    // Solo se recuperan líneas de productos que siguen en el menú.
                    this.lines = (saved.lines || [])
                        .map((l) => ({ ...l, product: this.catalog.find((p) => p.id === l.product_id) }))
                        .filter((l) => l.product && !l.product.soldOut);
                }
            } catch (e) {}
            if (!this.form.token) this.form.token = crypto.randomUUID();
            this.startTelegram();
            if (!this.store.delivery && this.form.service === 'delivery') this.form.service = 'togo';
            // Una hora guardada de otra visita puede ya no existir: se vuelve a "lo antes posible".
            if (this.form.when === 'later' && !this.visibleSlots().some((s) => s.value === this.form.pickup)) this.form = { ...this.form, when: 'asap', pickup: '' };
            this.$watch('lines', () => this.save());
            this.$watch('form', () => this.save());
        },
        /*
         * Dentro de Telegram (Mini App) la página se abre con ?source=telegram. Solo entonces se carga el script
         * de Telegram, para que quien entra por la web no le avise nada a nadie. Sus datos firmados viajan con el pedido
         * y el servidor los comprueba: así sabe a qué chat avisarle.
         */
        startTelegram() {
            if (!new URLSearchParams(location.search).has('source') && !location.hash.includes('tgWebAppData')) return;
            const script = document.createElement('script');
            script.src = 'https://telegram.org/js/telegram-web-app.js';
            script.onload = () => {
                const app = window.Telegram?.WebApp;
                if (!app) return;
                app.ready();
                app.expand();
                this.telegramInit = app.initData || '';
                const first = app.initDataUnsafe?.user?.first_name;
                if (first && !this.form.name) this.form.name = first;
            };
            document.head.appendChild(script);
        },
        save() {
            try {
                localStorage.setItem(
                    'pedir:borrador',
                    JSON.stringify({
                        savedAt: Date.now(),
                        form: { ...this.form, website: '' },
                        lines: this.lines.map(({ product, ...rest }) => rest),
                    }),
                );
            } catch (e) {}
        },

        get groups() {
            const map = new Map();
            this.catalog.forEach((p) => map.set(p.category, [...(map.get(p.category) || []), p]));
            return [...map].map(([name, products]) => ({ name, products }));
        },
        money(n) {
            const whole = Math.abs(n % 1) < 0.005;
            return new Intl.NumberFormat('es-MX', {
                style: 'currency',
                currency: 'MXN',
                minimumFractionDigits: whole ? 0 : 2,
                maximumFractionDigits: whole ? 0 : 2,
            }).format(n);
        },
        customizable(p) {
            return p.without.length > 0 || p.extras.length > 0 || p.options.length > 0;
        },
        countOf(p) {
            return this.lines.filter((l) => l.product_id === p.id).reduce((t, l) => t + l.qty, 0);
        },
        /* La partida sin cambios de un producto: es la que mueven el + y el − del menú en lo que no se personaliza. */
        plainIndex(p) {
            return this.lines.findIndex((l) => l.product_id === p.id && !l.without.length && !l.extras.length && !Object.keys(l.choices).length && !l.notes);
        },
        plainQty(p) {
            return this.lines[this.plainIndex(p)]?.qty ?? 0;
        },
        count() {
            return this.lines.reduce((t, l) => t + l.qty, 0);
        },
        atLimit() {
            return this.lines.length >= limits.lines;
        },
        notifyFull() {
            this.$dispatch('toast', { message: 'Tu pedido ya tiene ' + limits.lines + ' partidas. Junta o quita alguna.', type: 'error' });
        },
        clampQty(n) {
            return Math.min(limits.quantity, Math.max(1, parseInt(n, 10) || 1));
        },
        toggle(list, id) {
            const i = list.indexOf(id);
            i === -1 ? list.push(id) : list.splice(i, 1);
        },

        /* Lo que se puede personalizar abre el cuadro en cada toque (cada vez es una partida aparte); lo demás suma directo. */
        tap(p) {
            if (p.soldOut) return;
            if (this.customizable(p)) return this.openEditor(p);
            this.quickAdd(p, 1);
        },
        quickAdd(p, by) {
            const i = this.plainIndex(p);
            if (i !== -1) return this.bump(i, by);
            if (by < 0 || p.soldOut) return;
            if (this.atLimit()) return this.notifyFull();
            this.lines.push(this.newLine(p, 1, {}, [], [], ''));
        },
        newLine(p, qty, choices, without, extras, notes) {
            return { key: crypto.randomUUID(), product_id: p.id, product: p, qty, choices, without, extras, notes };
        },
        bump(i, by) {
            const l = this.lines[i];
            l.qty = Math.min(limits.quantity, l.qty + by);
            if (l.qty <= 0) this.lines.splice(i, 1);
            if (!this.lines.length) this.cart = false;
        },
        setQty(i, value) {
            this.lines[i].qty = this.clampQty(value);
        },

        openEditor(p, index = null) {
            if (index === null && this.atLimit()) return this.notifyFull();
            const line = index === null ? null : this.lines[index];
            const choices = {};
            p.options.forEach((g) => (choices[g.id] = line?.choices[g.id] ?? (g.required && g.choices.length === 1 ? g.choices[0].id : null)));
            this.missingGroup = null;
            this.editingLine = index;
            this.editor = { product: p, qty: line?.qty ?? 1, choices, without: [...(line?.without ?? [])], extras: [...(line?.extras ?? [])], notes: line?.notes ?? '' };
        },
        closeEditor() {
            this.editor = null;
            this.editingLine = null;
        },
        editorQty() {
            return this.editor?.qty ?? 1;
        },
        stepEditor(by) {
            this.editor.qty = this.clampQty(this.editor.qty + by);
        },
        pick(g, c) {
            const e = this.editor;
            e.choices[g.id] = e.choices[g.id] === c.id && !g.required ? null : c.id;
            if (this.missingGroup === g.id) this.missingGroup = null;
        },
        editorUnit() {
            const e = this.editor;
            if (!e) return 0;
            const extras = e.product.extras.filter((x) => e.extras.includes(x.id)).reduce((t, x) => t + x.price, 0);
            const chosen = e.product.options.flatMap((g) => g.choices.filter((c) => e.choices[g.id] === c.id)).reduce((t, c) => t + c.price, 0);
            return e.product.price + extras + chosen;
        },
        editorTotal() {
            return this.editorUnit() * this.editorQty();
        },
        saveEditor() {
            const e = this.editor;
            const missing = e.product.options.find((g) => g.required && !e.choices[g.id]);
            if (missing) {
                this.missingGroup = missing.id;
                return this.$nextTick(() => document.getElementById('group-' + missing.id)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
            }
            const choices = {};
            Object.entries(e.choices).forEach(([g, c]) => c && (choices[g] = c));
            const fields = { qty: e.qty, choices, without: [...e.without], extras: [...e.extras], notes: e.notes.trim() };
            if (this.editingLine === null) this.lines.push({ ...this.newLine(e.product, 1, {}, [], [], ''), ...fields });
            else Object.assign(this.lines[this.editingLine], fields);
            this.closeEditor();
        },
        removeEditing() {
            this.lines.splice(this.editingLine, 1);
            this.closeEditor();
            if (!this.lines.length) this.cart = false;
        },

        /* Lo que cambia cada partida, en etiquetas: es lo que distingue una de otra. */
        tags(l) {
            const p = l.product;
            return [
                ...p.options.flatMap((g) => g.choices.filter((c) => l.choices[g.id] === c.id).map((c) => ({ text: c.name, tone: 'choice' }))),
                ...p.without.filter((w) => l.without.includes(w.id)).map((w) => ({ text: 'Sin ' + w.name.toLowerCase(), tone: 'without' })),
                ...p.extras.filter((x) => l.extras.includes(x.id)).map((x) => ({ text: '+ ' + x.name, tone: 'extra' })),
            ];
        },
        lineUnit(l) {
            const p = l.product;
            const extras = p.extras.filter((x) => l.extras.includes(x.id)).reduce((t, x) => t + x.price, 0);
            const chosen = p.options.flatMap((g) => g.choices.filter((c) => l.choices[g.id] === c.id)).reduce((t, c) => t + c.price, 0);
            return p.price + extras + chosen;
        },
        lineTotal(l) {
            return this.lineUnit(l) * l.qty;
        },
        subtotal() {
            return this.lines.reduce((t, l) => t + this.lineTotal(l), 0);
        },
        fees() {
            // Comer aquí no lleva empaque, igual que en el mostrador.
            return { packaging: this.form.service === 'here' ? 0 : this.store.packagingFee, delivery: this.form.service === 'delivery' ? this.store.deliveryFee : 0 };
        },

        serviceOptions() {
            const fee = this.store.packagingFee;
            return [
                { key: 'togo', title: 'Paso a recoger', text: 'Te lo empacamos' + (fee > 0 ? ' (+' + this.money(fee) + ' de empaque)' : ''), enabled: true },
                { key: 'here', title: 'Comer aquí', text: 'Lo comes en el puesto, sin empaque', enabled: true },
                { key: 'delivery', title: 'A domicilio', text: this.store.delivery ? 'Te lo llevamos' + (this.store.deliveryFee > 0 ? ' (+' + this.money(this.store.deliveryFee) + ')' : '') : 'Por ahora no disponible', enabled: this.store.delivery },
            ];
        },
        whenLabel() {
            return { here: '¿A qué hora llegas?', delivery: '¿A qué hora lo quieres?' }[this.form.service] ?? '¿A qué hora pasas?';
        },
        /* Las horas que el servidor dio al abrir la página, sin las que ya no alcanzan a prepararse (el servidor vuelve a revisar al enviar). */
        visibleSlots() {
            return this.slots.filter((s) => s.at > Date.now() + limits.leadMinutes * 60000);
        },
        total() {
            const f = this.fees();
            return this.subtotal() + f.packaging + f.delivery;
        },

        openCart() {
            this.errors = {};
            this.cart = true;
        },
        async submit() {
            if (this.sending) return;
            this.errors = {};
            if (this.form.when === 'later' && !this.form.pickup) {
                this.errors = { pickup: this.visibleSlots().length ? 'Elige la hora.' : 'Ya no hay horas para elegir hoy. Usa "Lo antes posible".' };
                return document.getElementById('c-when')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
            }
            this.sending = true;
            const lines = this.lines.map((l) => ({
                product_id: l.product_id,
                qty: l.qty,
                notes: l.notes,
                without: l.without,
                extras: l.extras,
                choices: Object.values(l.choices),
            }));
            try {
                const result = await this.$wire.place(lines, { ...this.form, pickup: this.form.when === 'later' ? this.form.pickup : '', expected_total: this.total(), telegram_init: this.telegramInit });
                if (result && !result.ok) {
                    this.errors = result.errors || {};
                    if (result.slots) {
                        this.slots = result.slots;
                        if (!this.visibleSlots().some((s) => s.value === this.form.pickup)) this.form.pickup = '';
                        this.$nextTick(() => document.getElementById('c-when')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
                    }
                    if (!Object.keys(this.errors).length) this.errors = { store: 'No pudimos mandar tu pedido. Inténtalo otra vez.' };
                    return;
                }
                // Pedido enviado: ya no se necesita el borrador (se conservan el nombre y el teléfono).
                try {
                    localStorage.setItem(
                        'pedir:borrador',
                        JSON.stringify({ savedAt: Date.now(), form: { name: this.form.name, phone: this.form.phone, service: this.form.service }, lines: [] }),
                    );
                } catch (e) {}
            } catch (e) {
                this.errors = { store: 'Sin conexión. Revisa tu internet e inténtalo de nuevo.' };
            } finally {
                this.sending = false;
            }
        },
    }));
});
