// Michigan's 83 counties, so typing "Wayne" fills in "WAYNE COUNTY CIRCUIT COURT".

export const MI_COUNTIES = [
  'Alcona', 'Alger', 'Allegan', 'Alpena', 'Antrim', 'Arenac', 'Baraga', 'Barry', 'Bay', 'Benzie', 'Berrien', 'Branch',
  'Calhoun', 'Cass', 'Charlevoix', 'Cheboygan', 'Chippewa', 'Clare', 'Clinton', 'Crawford', 'Delta', 'Dickinson', 'Eaton',
  'Emmet', 'Genesee', 'Gladwin', 'Gogebic', 'Grand Traverse', 'Gratiot', 'Hillsdale', 'Houghton', 'Huron', 'Ingham', 'Ionia',
  'Iosco', 'Iron', 'Isabella', 'Jackson', 'Kalamazoo', 'Kalkaska', 'Kent', 'Keweenaw', 'Lake', 'Lapeer', 'Leelanau', 'Lenawee',
  'Livingston', 'Luce', 'Mackinac', 'Macomb', 'Manistee', 'Marquette', 'Mason', 'Mecosta', 'Menominee', 'Midland', 'Missaukee',
  'Monroe', 'Montcalm', 'Montmorency', 'Muskegon', 'Newaygo', 'Oakland', 'Oceana', 'Ogemaw', 'Ontonagon', 'Osceola', 'Oscoda',
  'Otsego', 'Ottawa', 'Presque Isle', 'Roscommon', 'Saginaw', 'St. Clair', 'St. Joseph', 'Sanilac', 'Schoolcraft', 'Shiawassee',
  'Tuscola', 'Van Buren', 'Washtenaw', 'Wayne', 'Wexford',
]

const key = (s: string) =>
  s
    .toLowerCase()
    .replace(/^saint\s+/, 'st ')
    .replace(/[.,]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

const BY_KEY = new Map(MI_COUNTIES.map((c) => [key(c), c]))

export const circuitCourt = (county: string) => `${county.toUpperCase()} COUNTY CIRCUIT COURT`

/**
 * Finds a Michigan county in what was typed ("wayne", "Oakland County", "st clair co.", or a full court name
 * in either style), or undefined.
 */
export function matchCounty(input: string): string | undefined {
  const k = key(input)
    .replace(/^(in\s+)?(the\s+)?circuit court for the county of\s+/, '')
    .replace(/\s+county circuit court$/, '')
    .replace(/\s+circuit court$/, '')
    .replace(/\s+(county|cty|co)$/, '')
    .replace(/^(the\s+)?county of\s+/, '')
    .trim()
  return BY_KEY.get(k)
}

/** Turns a county name into "WAYNE COUNTY CIRCUIT COURT" style; leaves anything else as typed. */
export function expandCourt(input: string): string {
  const c = matchCounty(input)
  return c ? circuitCourt(c) : input
}

/** Pulls "CIRCUIT COURT FOR THE COUNTY OF X" (any case) out of a pleading or order caption. */
export function courtFromText(text: string): string | undefined {
  const m = text.match(/circuit\s+court\s+for\s+the\s+county\s+of\s+([a-z. ]+?)(?:\s{2,}|\n|,|$)/i)
  const c = m ? matchCounty(m[1]) : undefined
  return c ? circuitCourt(c) : undefined
}
