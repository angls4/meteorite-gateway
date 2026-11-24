import { describe, expect, it } from 'vitest'

import {
  buildOption,
  percentFromPrice,
  priceFromPercent,
  toOptionValue,
  type ModelPrices,
} from './price-adjust'

const zero = { input: 0, output: 0, cache: 0, create_cache: 0 }

describe('price adjustment', () => {
  it('moves a price by a signed percentage with no upper limit', () => {
    expect(priceFromPercent(3, -50)).toBe(1.5)
    expect(priceFromPercent(3, 0)).toBe(3)
    expect(priceFromPercent(3, 250)).toBe(10.5)
    expect(priceFromPercent(3, -100)).toBe(0)
  })

  it('works out the percentage from a wanted price and back', () => {
    expect(percentFromPrice(3, 1.5)).toBe(-50)
    expect(percentFromPrice(3, 6)).toBe(100)
    expect(priceFromPercent(3, percentFromPrice(3, 2.1) ?? 0)).toBeCloseTo(2.1)
    expect(percentFromPrice(0, 1)).toBeNull()
    expect(percentFromPrice(3, -1)).toBeNull()
  })

  it('stores one number when every component moves the same', () => {
    expect(toOptionValue({ ...zero })).toBeNull()
    expect(
      toOptionValue({ input: -20, output: -20, cache: -20, create_cache: -20 })
    ).toBe(-20)
    expect(toOptionValue({ ...zero, output: 10, cache: -100 })).toEqual({
      output: 10,
      cache: -100,
    })
  })

  it('builds the whole option and drops models back at 0', () => {
    const ten = { input: -10, output: -10, cache: -10, create_cache: -10 }
    const models = [
      { model_name: 'a', adjustment: ten },
      { model_name: 'b', adjustment: { ...zero } },
    ] as ModelPrices[]
    expect(buildOption(models, 'b', { ...zero, output: 5 })).toEqual({
      a: -10,
      b: { output: 5 },
    })
    expect(buildOption(models, 'a', { ...zero })).toEqual({})
    expect(
      buildOption(models, 'new', {
        input: 1,
        output: 1,
        cache: 1,
        create_cache: 1,
      })
    ).toEqual({ a: -10, new: 1 })
  })
})
