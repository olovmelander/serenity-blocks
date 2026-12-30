/**
 * @fileoverview Spatial Navigation Utility
 * Handles 2D navigation for gamepad/keyboard interfaces
 */

/**
 * What a controller or keyboard can land on. Links count only as `a[href]` and
 * `area[href]`: a bare `[href]` also matches the SVG `<use href>` icons inside buttons,
 * which take no focus and left the D-pad stuck on the pause sheet's Resume. A native
 * select that an enhanced dropdown or segmented control stands in for is not one: the
 * D-pad landed on that hidden control.
 */
export const FOCUSABLE_SELECTOR = [
    'button:not([disabled])',
    'a[href]',
    'area[href]',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled]):not(.cosmic-select__native)',
    'textarea:not([disabled])',
    // A <details> toggle ("More rules" on the local setup): the D-pad could not open it.
    'summary',
    '[tabindex]:not([tabindex="-1"])',
].join(', ');

export class SpatialNavigation {
    /**
     * Find the best candidate element to focus in a given direction
     * @param {HTMLElement} currentElement - The currently focused element
     * @param {'up'|'down'|'left'|'right'} direction - Navigation direction
     * @param {HTMLElement} container - The container to restrict search to (optional)
     * @returns {HTMLElement|null} The best candidate or null if none found
     */
    static findNextElement(currentElement, direction, container = document.body) {
        if (!currentElement) return null;

        const focusables = this.getFocusableElements(container);
        const currentRect = currentElement.getBoundingClientRect();
        const candidates = focusables.filter((el) => el !== currentElement);

        let bestCandidate = null;
        let bestScore = Infinity;

        for (const candidate of candidates) {
            const candidateRect = candidate.getBoundingClientRect();

            if (!this.isValidCandidate(currentRect, candidateRect, direction)) {
                continue;
            }

            const score = this.calculateScore(currentRect, candidateRect, direction);
            if (score < bestScore) {
                bestScore = score;
                bestCandidate = candidate;
            }
        }

        return bestCandidate;
    }

    /**
     * Get all focusable elements within a container
     * @param {HTMLElement} container
     * @returns {HTMLElement[]}
     */
    static getFocusableElements(container) {
        const elements = Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR));

        return elements.filter((el) => {
            const style = window.getComputedStyle(el);
            if (style.display === 'none' || style.visibility === 'hidden' || el.offsetParent === null) return false;
            if (el.classList.contains('readonly')) return false; // Skip readonly displays
            // Inside a closed <details> a control keeps its box but cannot take focus
            // (content-visibility: hidden): chosen as the nearest, it held the D-pad and the
            // arrow keys where they were.
            return typeof el.checkVisibility !== 'function' || el.checkVisibility();
        });
    }

    /**
     * Check if a candidate is in the valid direction relative to current element
     */
    static isValidCandidate(current, candidate, direction) {
        // Tolerance to allow for slight misalignments
        const tolerance = 10;

        switch (direction) {
        case 'up':
            return candidate.bottom <= current.top + tolerance;
        case 'down':
            return candidate.top >= current.bottom - tolerance;
        case 'left':
            return candidate.right <= current.left + tolerance;
        case 'right':
            return candidate.left >= current.right - tolerance;
        default:
            return false;
        }
    }

    /**
     * Calculate a score for a candidate (lower is better)
     * Prioritizes elements that are closer and better aligned
     */
    static calculateScore(current, candidate, direction) {
        const currentCenter = {
            x: current.left + current.width / 2,
            y: current.top + current.height / 2,
        };
        const candidateCenter = {
            x: candidate.left + candidate.width / 2,
            y: candidate.top + candidate.height / 2,
        };

        let distance;
        let alignment;

        switch (direction) {
        case 'up':
        case 'down':
            // Main axis: Y, Cross axis: X
            distance = Math.abs(currentCenter.y - candidateCenter.y);
            alignment = Math.abs(currentCenter.x - candidateCenter.x);
            break;
        case 'left':
        case 'right':
            // Main axis: X, Cross axis: Y
            distance = Math.abs(currentCenter.x - candidateCenter.x);
            alignment = Math.abs(currentCenter.y - candidateCenter.y);
            break;
        default:
            return 0;
        }

        // Weight alignment heavily to prefer items directly in line
        // But not so heavily that we skip close items that are slightly offset
        return distance + (alignment * 2.5);
    }
}
