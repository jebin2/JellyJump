/**
 * Up and down buttons for a row of a list that is put in order by dragging:
 * dragging needs a mouse, so touch and the keyboard had no way to do it.
 * @param {Object} options
 * @param {HTMLElement} options.list - the rows' container, drawn again by `move`
 * @param {number} options.index - this row's place
 * @param {number} options.count - how many rows there are
 * @param {string} options.name - what the row holds, for screen readers
 * @param {(from: number, to: number) => void} options.move - reorders and redraws
 * @returns {HTMLElement}
 */
export function moveButtons({ list, index, count, name, move }) {
    const group = document.createElement('div');
    group.className = 'move-btns';
    for (const [step, sign, label] of /** @type {[number, string, string][]} */ ([
        [-1, '▲', `Move ${name} up`],
        [1, '▼', `Move ${name} down`],
    ])) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'move-btn';
        button.textContent = sign;
        button.title = step < 0 ? 'Move up' : 'Move down';
        button.setAttribute('aria-label', label);
        button.disabled = index + step < 0 || index + step >= count;
        button.addEventListener('click', (e) => {
            e.stopPropagation();
            move(index, index + step);
            // The focus follows the row, so it can be moved on.
            const moved = list.querySelectorAll('.move-btns')[index + step];
            const [up, down] = moved?.querySelectorAll('button') ?? [];
            const same = step < 0 ? up : down;
            (same?.disabled ? (step < 0 ? down : up) : same)?.focus();
        });
        group.append(button);
    }
    return group;
}
