import { describe, expect, it } from "vitest";
import { parseOfx } from "./ofx";

const OFX_BANQUE = `OFXHEADER:100
DATA:OFXSGML
CHARSET:1252

<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><CURDEF>EUR
<BANKACCTFROM><BANKID>30004<ACCTID>00012345678<ACCTTYPE>CHECKING</BANKACCTFROM>
<BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261105120000[+1:CET]<TRNAMT>-12,50<FITID>a1<NAME>RETRAIT DAB</STMTTRN>
<STMTTRN><TRNTYPE>INT<DTPOSTED>20261231<TRNAMT>40.10<FITID>a2<NAME>INTERETS &amp; PRIMES<MEMO>ANNEE 2026</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

const OFX_TITRES = `<?xml version="1.0"?><?OFX OFXHEADER="200"?><OFX><INVSTMTMSGSRSV1><INVSTMTTRNRS><INVSTMTRS>
<INVACCTFROM><BROKERID>x</BROKERID><ACCTID>ABC9876</ACCTID></INVACCTFROM><INVTRANLIST>
<BUYSTOCK><INVBUY><INVTRAN><FITID>b1</FITID><DTTRADE>20261010</DTTRADE></INVTRAN><SECID><UNIQUEID>FR0000120073</UNIQUEID><UNIQUEIDTYPE>ISIN</UNIQUEIDTYPE></SECID><UNITS>3</UNITS><UNITPRICE>180</UNITPRICE><COMMISSION>1.5</COMMISSION><TOTAL>-541.5</TOTAL></INVBUY><BUYTYPE>BUY</BUYTYPE></BUYSTOCK>
<SELLMF><INVSELL><INVTRAN><DTTRADE>20261011</DTTRADE></INVTRAN><SECID><UNIQUEID>LU1681043599</UNIQUEID></SECID><UNITS>-2</UNITS><TOTAL>1000</TOTAL></INVSELL></SELLMF>
<INCOME><INVTRAN><DTTRADE>20261012</DTTRADE></INVTRAN><SECID><UNIQUEID>FR0000120073</UNIQUEID></SECID><INCOMETYPE>DIV</INCOMETYPE><TOTAL>9</TOTAL></INCOME>
</INVTRANLIST></INVSTMTRS></INVSTMTTRNRS></INVSTMTMSGSRSV1>
<SECLISTMSGSRSV1><SECLIST><STOCKINFO><SECINFO><SECID><UNIQUEID>FR0000120073</UNIQUEID></SECID><SECNAME>AIR LIQUIDE</SECNAME></SECINFO></STOCKINFO></SECLIST></SECLISTMSGSRSV1></OFX>`;

describe("lecture des relevés OFX", () => {
  it("OFX bancaire en SGML : dates, montants à virgule, entités, numéro de compte tronqué", () => {
    const { lines, accountRef } = parseOfx(OFX_BANQUE);
    expect(accountRef).toBe("5678");
    expect(lines[0]).toMatchObject({ date: "2026-11-05", amount: -12.5, label: "RETRAIT DAB" });
    expect(lines[1]).toMatchObject({ date: "2026-12-31", amount: 40.1, label: "INTERETS & PRIMES ANNEE 2026", typeHint: "intérêts" });
  });

  it("OFX titres : achats, ventes et revenus avec ISIN, quantité et frais", () => {
    const { lines } = parseOfx(OFX_TITRES);
    expect(lines.find((l) => l.typeHint === "achat")).toMatchObject({ date: "2026-10-10", amount: -541.5, quantity: 3, fee: 1.5, isin: "FR0000120073", assetName: "AIR LIQUIDE" });
    expect(lines.find((l) => l.typeHint === "vente")).toMatchObject({ amount: 1000, quantity: 2, isin: "LU1681043599" });
    expect(lines.find((l) => l.typeHint === "dividende")).toMatchObject({ amount: 9 });
  });

  it("fichier piégé (ouvrantes sans fermante) : lu en temps linéaire, sans bloquer", () => {
    const trap = "<OFX>" + "<STMTTRN><SECINFO><BUYSTOCK>".repeat(150_000);
    const start = Date.now();
    expect(parseOfx(trap).lines).toEqual([]);
    expect(Date.now() - start).toBeLessThan(1000);
  });

  it("blocs successifs et casse indifférente", () => {
    const { lines } = parseOfx("<ofx><stmttrn><TRNAMT>1<DTPOSTED>20260101</stmttrn><STMTTRN><TRNAMT>2<DTPOSTED>20260102</STMTTRN><STMTTRN><TRNAMT>3");
    expect(lines.map((l) => l.amount)).toEqual([1, 2]);
  });
});
