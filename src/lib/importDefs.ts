/** What every import screen knows about its columns: names, other spellings, and how dates are read. */
export interface ImportField {
  key: string;          // the name the database function expects
  label: string;        // shown to the user
  aliases?: string[];   // other headings that mean the same thing
  required?: boolean;
  hint?: string;
  adminOnly?: boolean;
}

export const normHead = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

const MONTHS: Record<string, string> = { jan: "01", feb: "02", mar: "03", apr: "04", may: "05", jun: "06", jul: "07", aug: "08", sep: "09", oct: "10", nov: "11", dec: "12" };

/** "10/11/2026 10:30", "10-Nov-2026", "2026-11-10 10:30" ... -> ISO with the India offset. Unknown text is returned unchanged. */
export function toIso(v: string): string {
  const s = (v ?? "").trim();
  if (!s) return "";
  const t = (h?: string, m?: string, ap?: string) => {
    let hh = Number(h ?? 0);
    if (ap) { const pm = /p/i.test(ap); if (pm && hh < 12) hh += 12; if (!pm && hh === 12) hh = 0; }
    return `${String(hh).padStart(2, "0")}:${(m ?? "00").padStart(2, "0")}:00`;
  };
  const tail = String.raw`(?:[ T]+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?)?$`;
  let m = s.match(new RegExp(String.raw`^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})` + tail));
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}T${t(m[4], m[5], m[6])}+05:30`;
  m = s.match(new RegExp(String.raw`^(\d{1,2})[ \-/]([A-Za-z]{3})[a-z]*[ \-/,]+(\d{4})` + tail));
  if (m && MONTHS[m[2].toLowerCase()]) return `${m[3]}-${MONTHS[m[2].toLowerCase()]}-${m[1].padStart(2, "0")}T${t(m[4], m[5], m[6])}+05:30`;
  m = s.match(new RegExp(String.raw`^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})` + tail));
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}T${t(m[4], m[5], m[6])}+05:30`;
  return s;
}

const RMA_DATE_KEYS = ["calllogged", "createddate", "lastupdated", "repairscheduleddatetime", "repairscheduleddatetime2",
  "repairscheduleddatetime3", "repairscheduleddatetime4", "repairscheduleddatetime5", "repairscheduleddatetime6",
  "holdfrom", "holdto", "srcreateddate", "jrcreateddate"];

export const CALL_FIELDS: ImportField[] = [
  { key: "serialnumber", label: "Serial number", aliases: ["serial", "serialno", "sn", "productserial", "deviceserial", "serialnum"], hint: "Used to find the same product and customer again" },
  { key: "rmanumber", label: "RMA number", aliases: ["rma", "rmano", "rmaid", "ticketno", "ticketnumber", "callno", "callnumber", "caseid", "caseno"], hint: "A call whose RMA is already saved is skipped" },
  { key: "itemcategory", label: "Product type", aliases: ["category", "producttype", "type", "itemtype"] },
  { key: "productmodelname", label: "Model", aliases: ["model", "modelname", "modelno", "productmodel", "productname", "item"] },
  { key: "brand", label: "Brand", aliases: ["make", "manufacturer", "company name"] },
  { key: "givenname", label: "Customer first name", aliases: ["firstname", "customerfirstname", "first"] },
  { key: "familyname", label: "Customer last name", aliases: ["lastname", "surname", "customerlastname", "last"] },
  { key: "customername", label: "Customer full name", aliases: ["name", "customer", "partyname", "client", "clientname", "customername"], hint: "Use this if the file has one name column" },
  { key: "contactnumber", label: "Customer phone", aliases: ["contact", "phone", "mobile", "mobileno", "phoneno", "phonenumber", "mobilenumber", "customerphone", "telephone"] },
  { key: "customeraddress", label: "Address", aliases: ["address", "customeraddress", "addr"] },
  { key: "postalcode", label: "Pincode", aliases: ["pincode", "pin", "zip", "zipcode", "postal"] },
  { key: "city", label: "City", aliases: ["town", "district"] },
  { key: "warrantystatus", label: "Warranty status", aliases: ["warranty", "warrantytype"] },
  { key: "runningstatus", label: "Call status (open / closed)", aliases: ["status", "callstatus", "currentstatus"], hint: "Closed / completed becomes a closed call" },
  { key: "concurrentstatus", label: "Concurrent status", aliases: ["concurrent"] },
  { key: "servicetype", label: "Service type (carry-in / on-site)", aliases: ["service", "calltype"] },
  { key: "calllogged", label: "Call logged date", aliases: ["calldate", "loggeddate", "loggedon", "date", "calllogdate"] },
  { key: "createddate", label: "Created date", aliases: ["created", "createdon", "createdat"] },
  { key: "lastupdated", label: "Last updated", aliases: ["updated", "updatedon", "modified", "closeddate", "closedon"] },
  { key: "customernote", label: "Customer note / problem", aliases: ["problem", "complaint", "issue", "reportedproblem", "customercomplaint", "fault"] },
  { key: "internalnote", label: "Internal note (private)", aliases: ["note", "notes", "remarks", "remark", "comments", "privatenote"] },
  { key: "areacode", label: "Area code", aliases: ["area", "region"] },
  { key: "incomingsource", label: "Incoming source", aliases: ["source", "callsource"] },
  { key: "assignedto", label: "Assigned to", aliases: ["engineer", "technician", "assignee"] },
  { key: "servicecentername", label: "Service centre name", aliases: ["servicecenter", "servicecentre", "centre", "center"] },
  { key: "rmaholdstatus", label: "RMA hold status", aliases: ["holdstatus"] },
  { key: "repairscheduleddatetime", label: "Repair scheduled 1", aliases: ["scheduled", "scheduledon"] },
  { key: "repairscheduleddatetime2", label: "Repair scheduled 2" },
  { key: "repairscheduleddatetime3", label: "Repair scheduled 3" },
  { key: "repairscheduleddatetime4", label: "Repair scheduled 4" },
  { key: "repairscheduleddatetime5", label: "Repair scheduled 5" },
  { key: "repairscheduleddatetime6", label: "Repair scheduled 6" },
  { key: "holdfrom", label: "Hold from" },
  { key: "holdto", label: "Hold to" },
  { key: "srnumber", label: "SR number", aliases: ["srno", "sr"] },
  { key: "jrnumber", label: "JR number", aliases: ["jrno", "jr"] },
  { key: "srcreateddate", label: "SR created date" },
  { key: "jrcreateddate", label: "JR created date" },
  { key: "courier", label: "Courier" },
  { key: "docketnumber", label: "Docket number", aliases: ["docket", "docketno", "awb", "awbno"] },
  { key: "company", label: "Customer company", aliases: ["companyname", "organisation", "organization"] },
  { key: "email", label: "Email", aliases: ["emailid", "mail"] },
];

export const STOCK_FIELDS: ImportField[] = [
  { key: "partname", label: "Part name", aliases: ["name", "item", "itemname", "description", "partdescription", "product"], required: true },
  { key: "partcode", label: "Part code", aliases: ["code", "partno", "partnumber", "itemcode", "sku", "partnum"], hint: "Items are matched by part code, then by name" },
  { key: "productname", label: "Product it fits", aliases: ["model", "fitsproduct", "printermodel"] },
  { key: "partcategory", label: "Part category", aliases: ["category", "type", "group"], hint: "Write Service for a service item" },
  { key: "refno", label: "Ref no.", aliases: ["ref", "reference", "referenceno", "srno", "slno"] },
  { key: "specification", label: "Specification", aliases: ["spec", "specs", "details"] },
  { key: "manufacturercode", label: "Manufacturer code", aliases: ["mfgcode", "mfrcode", "oemcode", "mpn"] },
  { key: "qty", label: "Quantity", aliases: ["quantity", "stock", "stockqty", "qtyinhand", "available", "balance"] },
  { key: "salespriceinr", label: "Selling price (INR)", aliases: ["salesprice", "price", "sellingprice", "mrp", "rate", "salerate", "sellprice"] },
  { key: "remark", label: "Remark", aliases: ["remarks", "note", "notes"] },
  { key: "costpriceinr", label: "Cost price (INR)", aliases: ["cost", "costprice", "purchaseprice", "buyprice"], adminOnly: true },
  { key: "minstock", label: "Minimum stock (alert)", aliases: ["min", "minqty", "reorder", "alertat"] },
  { key: "isservice", label: "Is service (yes / no)", aliases: ["service"] },
  { key: "serialnos", label: "Serial numbers (separated by ;)", aliases: ["serials", "serialnumbers", "serialno"] },
];

export const LOCATION_FIELDS: ImportField[] = [
  { key: "name", label: "Location name", aliases: ["location", "area", "place", "city", "village", "site"], required: true },
  { key: "km", label: "Distance (km)", aliases: ["kms", "distance", "distancekm", "kilometer", "kilometre"] },
  { key: "pincode", label: "Pincode(s)", aliases: ["pin", "pincodes", "zip", "postalcode"], hint: "Several pincodes can be separated by commas" },
  { key: "address", label: "Address / area", aliases: ["addr", "details", "landmark"] },
];

/** Convert one mapped row before it is sent to the database. */
export function fixCallRow(r: Record<string, string>): Record<string, string> {
  const o = { ...r };
  for (const k of RMA_DATE_KEYS) if (o[k]) o[k] = toIso(o[k]);
  return o;
}
