/**
 * Compute the greatest common divisor of two integers using Euclid's algorithm.
 *
 * @param {number} num1 - First number.
 * @param {number} num2 - Second number.
 * @returns {number}
 */
export function greatestCommonDivisor(num1: number, num2: number) {
    let a = Math.abs(num1);
    let b = Math.abs(num2);

    while (b) {
        const remainder = a % b;

        a = b;
        b = remainder;
    }

    return a;
}

/**
 * Calculate least common multiple using gcd.
 *
 * @param {number} num1 - First number.
 * @param {number} num2 - Second number.
 * @returns {number}
 */
export function leastCommonMultiple(num1: number, num2: number) {
    if (num1 === 0 || num2 === 0) {
        return 0;
    }

    return Math.abs(num1 / greatestCommonDivisor(num1, num2) * num2);
}
