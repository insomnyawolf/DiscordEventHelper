import Component from "../component.js";
import { confirmAction } from "../../js/confirm.js";

export const SlotMode = Object.freeze({
    Fixed: 'fixed',
    Relative: 'relative',
});

export default class TimestampEntry extends Component {
    /** Stable internal key (used by "relative to" links); the label is the template tag. */
    SlotID = '';
    #tag = '';
    ReferenceSlot = undefined;
    Manager = undefined;

    get Mode() { return this.DataRef.Mode.value; }
    set Mode(value) {
        const next = value === SlotMode.Relative ? SlotMode.Relative : SlotMode.Fixed;
        this.DataRef.Mode.value = next;
        this.dataset.mode = next;
        this.SetUiMode(next === SlotMode.Fixed, next === SlotMode.Relative);
    }

    get Label() { return this.DataRef.label.value; }
    set Label(val) {
        this.DataRef.label.value = val ?? '';
        this.#tag = this.Label.trim();
    }

    get DatetimeLocal() { return this.DataRef.DateTimeInput.value; }
    set DatetimeLocal(val) {
        this.DataRef.DateTimeInput.value = val ?? '';
    }

    get OffsetMinutes() {
        const sign = Number(this.DataRef.OffsetSignSelect.value) < 0 ? -1 : 1;
        const hrs = parseInt(this.DataRef.OffsetHours.value || '0', 10) || 0;
        const mins = parseInt(this.DataRef.OffsetMinutes.value || '0', 10) || 0;
        return sign * (hrs * 60 + mins);
    }
    set OffsetMinutes(total) {
        const num = Number(total) || 0;
        const abs = Math.abs(num);
        this.DataRef.OffsetSignSelect.value = num < 0 ? '-1' : '+1';
        this.DataRef.OffsetHours.value = String(Math.floor(abs / 60));
        this.DataRef.OffsetMinutes.value = String(abs % 60);
    }

    get Style() { return this.DataRef.style.value; }
    set Style(val) {
        this.DataRef.style.value = val ?? '';
    }

    /** Shows the resolved date/time under a relative slot (hidden for fixed slots or when unresolved). */
    set ComputedDatetimeLocal(val) {
        const date = val ? new Date(val) : null;
        const out = this.DataRef.Computed;
        const show = this.Mode === SlotMode.Relative && date && !isNaN(date);
        out.hidden = !show;
        out.textContent = show ? `→ ${date.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : '';
        out.title = show ? `Resolves to ${date.toLocaleString([], { dateStyle: 'full', timeStyle: 'short' })}` : '';
    }

    /** Flags a label shared with another slot: only the first one would resolve in the template. */
    set Duplicate(isDuplicate) {
        const input = this.DataRef.label;
        input.classList.toggle('is-duplicate', isDuplicate);
        input.title = isDuplicate
            ? 'Another timestamp has this label; only the first one is used by {tags}'
            : 'Label (also the {tag} name used in the template)';
    }

    ComponentReady() {
        const dr = this.DataRef;
        this.RelativeGroup = dr.RelativeGroup;
        this.FixedGroup = dr.FixedGroup;
        this.ReferenceSelect = dr.Reference;

        dr.InsertTag.addEventListener('click', () => this.Emit('insert-tag', { tag: this.#tag }));
        dr.MoveUp.addEventListener('click', () => this.Manager.MoveSlot(this, -1));
        dr.MoveDown.addEventListener('click', () => this.Manager.MoveSlot(this, 1));
        dr.DuplicateSlot.addEventListener('click', () => this.Manager.DuplicateSlot(this));
        dr.RemoveSlot.addEventListener('click', async () => {
            if (await confirmAction('Remove Timestamp', `Remove timestamp "${this.#tag}"? Any {${this.#tag}} tags using it will stop resolving.`)) this.Remove();
        });
        dr.Mode.addEventListener('change', () => {
            this.Mode = dr.Mode.value;
            this.FillReferenceOptions();
            this.#notifyManager();
        });

        // The label is the tag used in the template; renaming it rewrites the template's tags.
        // An empty label keeps the previous tag until a new one is typed.
        dr.label.addEventListener('input', () => {
            const next = this.Label.trim();
            if (next && next !== this.#tag) {
                this.Emit('slot-label-change', { oldLabel: this.#tag, newLabel: next });
                this.#tag = next;
            }
            this.#notifyManager();
        });

        dr.DateTimeInput.addEventListener('input', () => this.#notifyManager());
        dr.style.addEventListener('change', () => this.#notifyManager());
        dr.OffsetSignSelect.addEventListener('change', () => this.#notifyManager());
        dr.OffsetHours.addEventListener('input', () => this.#notifyManager());
        dr.OffsetMinutes.addEventListener('input', () => this.#notifyManager());

        this.ReferenceSelect.addEventListener('focus', () => this.FillReferenceOptions());
        this.ReferenceSelect.addEventListener('change', () => {
            const selectedOpt = this.ReferenceSelect.selectedOptions[0];
            this.ReferenceSlot = selectedOpt ? selectedOpt.refValue : undefined;
            this.#notifyManager();
        });
    }

    Remove() {
        this.Manager?.RemoveSlot(this);
        this.remove();
    }

    SetUiMode(fixedVisible, relativeVisible) {
        this.FixedGroup.hidden = !fixedVisible;
        this.RelativeGroup.hidden = !relativeVisible;
    }

    GetValidReferenceSlots() {
        return (this.Manager?.Slots || []).filter(i => i !== this);
    }

    FillReferenceOptions() {
        const refSelect = this.ReferenceSelect;
        if (!refSelect) return;
        const currentId = this.ReferenceSlot?.SlotID || refSelect.value;
        const refs = this.GetValidReferenceSlots();

        const options = refs.map(ref => {
            const opt = new Option(ref.Label || ref.SlotID, ref.SlotID);
            opt.refValue = ref;
            return opt;
        });

        refSelect.replaceChildren(...options);
        if (currentId && refs.some(r => r.SlotID === currentId)) {
            refSelect.value = currentId;
            this.ReferenceSlot = refs.find(r => r.SlotID === currentId);
        } else if (refs.length > 0) {
            refSelect.selectedIndex = 0;
            this.ReferenceSlot = refs[0];
        } else {
            this.ReferenceSlot = undefined;
        }
    }

    toSlotData() {
        return {
            id: this.SlotID,
            label: this.Label,
            mode: this.Mode,
            style: this.Style,
            datetimeLocal: this.DatetimeLocal,
            refId: this.ReferenceSlot ? this.ReferenceSlot.SlotID : '',
            offsetMinutes: this.OffsetMinutes,
        };
    }

    #notifyManager() {
        this.Manager.RecomputeAll();
    }
}
