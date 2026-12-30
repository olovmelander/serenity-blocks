// @ts-check

/**
 * Spring-damped value with velocity.
 * Simulates a spring that settles back to 0.
 */
export class SpringValue {
    constructor(stiffness = 180, damping = 12) {
        this.value = 0;
        this.velocity = 0;
        this.stiffness = stiffness;
        this.damping = damping;
    }

    /** Apply an instantaneous impulse (adds to velocity) */
    impulse(amount) {
        this.velocity += amount;
    }

    /** Set value directly (immediate displacement) */
    set(amount) {
        this.value += amount;
    }

    /** Step the spring simulation forward by dt seconds */
    step(dt) {
        // Spring force: F = -kx - cv
        const springForce = -this.stiffness * this.value;
        const dampingForce = -this.damping * this.velocity;
        const acceleration = springForce + dampingForce;

        this.velocity += acceleration * dt;
        this.value += this.velocity * dt;

        // Kill tiny residual motion
        if (Math.abs(this.value) < 0.0005 && Math.abs(this.velocity) < 0.005) {
            this.value = 0;
            this.velocity = 0;
        }
    }

    /** Check if at rest */
    isAtRest() {
        return this.value === 0 && this.velocity === 0;
    }

    /** Reset to rest */
    reset() {
        this.value = 0;
        this.velocity = 0;
    }
}
