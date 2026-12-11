import Component from "../component.js"

import Slot from "../timestamp-manager-item/main.js"

export default class extends Component {

    /** @type {HTMLElement} */
    childrenDom = undefined;

    /** @type {Slot[]} slots */
    Slots = [];

    // When componrnt is ready
    ComponentReady() {
        this.childrenDom = this.DataRef.timestampList;
        this.DataRef.addTimestampBtn.addEventListener('click', () => this.AddSlot());
    }

    GetNextSlotId(slots) {
        const used = new Set(
            slots.map(function (s) {
                return s.id;
            })
        );
        let n = slots.length + 1;
        while (used.has('t' + n)) {
            n += 1;
        }
        return 't' + n;
    }

    // 1. Runs when the element is added to the page (after the template is rendered)
    AddSlot() {
        const newId = this.GetNextSlotId(this.Slots);
        const lastSlot = this.Slots[this.Slots.length - 1];

        /** @type {Slot} */
        const item = document.createElement('timestamp-manager-item');

        this.childrenDom.appendChild(item);

        item.Manager = this;

        item.SlotID = newId;
        item.Label = 'Slot ' + newId.toUpperCase();
        item.DatetimeLocal = '';
        item.Mode = lastSlot ? 'relative' : 'fixed';
        item.OffsetMinutes= lastSlot ? 60 : 0;

        this.Slots.push(item);

    }

    /** @param {Slot} Slot */
    RemoveSlot(Slot) {
       
        this.Slots = this.Slots.filter(i => i !== Slot);

        for (const s of this.Slots) {
            if (s.ReferenceSlot === Slot)
            {
                s.Mode = "fixed";
                s.ChangeRelativeSlot(undefined)
            }
        }
    }
}