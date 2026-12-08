import { describe, expect, it } from 'vitest'
import { courtFromText, expandCourt, MI_COUNTIES } from './courts'

describe('court names', () => {
  it('has all 83 Michigan counties', () => {
    expect(MI_COUNTIES.length).toBe(83)
  })
  it('expands a county into the circuit court name', () => {
    expect(expandCourt('Wayne')).toBe('WAYNE COUNTY CIRCUIT COURT')
    expect(expandCourt('  oakland county ')).toBe('OAKLAND COUNTY CIRCUIT COURT')
    expect(expandCourt('St Clair')).toBe('ST. CLAIR COUNTY CIRCUIT COURT')
    expect(expandCourt('saint joseph co.')).toBe('ST. JOSEPH COUNTY CIRCUIT COURT')
    expect(expandCourt('grand traverse')).toBe('GRAND TRAVERSE COUNTY CIRCUIT COURT')
    expect(expandCourt('Genesee County Circuit Court')).toBe('GENESEE COUNTY CIRCUIT COURT')
    expect(expandCourt('Circuit Court for the County of Saginaw')).toBe('SAGINAW COUNTY CIRCUIT COURT')
  })
  it('leaves anything else alone', () => {
    expect(expandCourt('Court of Claims')).toBe('Court of Claims')
    expect(expandCourt('WAYNE COUNTY CIRCUIT COURT')).toBe('WAYNE COUNTY CIRCUIT COURT')
    expect(expandCourt('')).toBe('')
  })
  it('reads the court from an order caption', () => {
    expect(courtFromText('STATE OF MICHIGAN\nIN THE CIRCUIT COURT FOR THE COUNTY OF GENESEE\nJOHN DOE')).toBe('GENESEE COUNTY CIRCUIT COURT')
  })
})
