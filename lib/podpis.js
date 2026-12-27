'use strict';
/* Certyfikaty KSeF, podpis XAdES żądania logowania i kody weryfikujące. */
const crypto = require('crypto');
const forge = require('node-forge');

const DS = 'http://www.w3.org/2000/09/xmldsig#';
const XA = 'http://uri.etsi.org/01903/v1.3.2#';
const C14 = 'http://www.w3.org/2001/10/xml-exc-c14n#';
const S256 = 'http://www.w3.org/2001/04/xmlenc#sha256';
const sha = (d) => crypto.createHash('sha256').update(d).digest('base64');
const b64url = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#xD;');

/** Wczytuje parę certyfikat + klucz i sprawdza, czy do siebie pasują. */
function wczytaj(certDane, kluczPem, haslo) {
  let cert, klucz;
  try { cert = new crypto.X509Certificate(certDane); } catch { throw new Error('To nie jest plik certyfikatu (.crt, .cer lub .pem).'); }
  try { klucz = crypto.createPrivateKey({ key: kluczPem, format: 'pem', passphrase: haslo || undefined }); } catch (e) {
    if (/passphrase|bad decrypt|decrypt|interrupted|cancelled/i.test(e.message)) throw new Error('Hasło do klucza prywatnego jest niepoprawne albo go brakuje.');
    throw new Error('To nie jest plik klucza prywatnego (.key).');
  }
  if (!cert.checkPrivateKey(klucz)) throw new Error('Klucz prywatny nie pasuje do tego certyfikatu.');
  const typ = klucz.asymmetricKeyType;
  if (typ !== 'rsa' && !(typ === 'ec' && klucz.asymmetricKeyDetails.namedCurve === 'prime256v1')) throw new Error('Nieobsługiwany rodzaj klucza (potrzebny RSA albo EC P-256).');
  return { cert, klucz };
}
function opis(cert) {
  const cn = /^CN=(.*)$/m.exec(cert.subject || '');
  return { nazwa: cn ? cn[1] : 'certyfikat', wazny: new Date(cert.validTo).toISOString(), od: new Date(cert.validFrom).toISOString(), numer: cert.serialNumber, wlasny: cert.subject === cert.issuer };
}

function podpisz(dane, klucz) {
  return klucz.asymmetricKeyType === 'ec'
    ? crypto.sign('sha256', Buffer.from(dane), { key: klucz, dsaEncoding: 'ieee-p1363' })
    : crypto.sign('sha256', Buffer.from(dane), klucz);
}

/** Podpisane żądanie logowania. Wszystkie fragmenty są od razu w postaci kanonicznej (exc-c14n). */
function zadanieLogowania(wyzwanie, nip, { cert, klucz }, teraz = new Date()) {
  const wnetrze = `<AuthTokenRequest xmlns="http://ksef.mf.gov.pl/auth/token/2.0"><Challenge>${esc(wyzwanie)}</Challenge><ContextIdentifier><Nip>${nip}</Nip></ContextIdentifier><SubjectIdentifierType>certificateSubject</SubjectIdentifierType>`;
  const dok = wnetrze + '</AuthTokenRequest>';
  const wystawca = cert.issuer.split('\n').reverse().map((r) => { const i = r.indexOf('='); return r.slice(0, i + 1) + r.slice(i + 1).replace(/([,+"\\<>;])/g, '\\$1'); }).join(', ');
  const wlasciwosci = `<xades:SignedProperties xmlns:xades="${XA}" Id="SignedProperties"><xades:SignedSignatureProperties><xades:SigningTime>${new Date(teraz.getTime() - 60000).toISOString()}</xades:SigningTime><xades:SigningCertificate><xades:Cert><xades:CertDigest>`
    + `<ds:DigestMethod xmlns:ds="${DS}" Algorithm="${S256}"></ds:DigestMethod><ds:DigestValue xmlns:ds="${DS}">${sha(cert.raw)}</ds:DigestValue></xades:CertDigest><xades:IssuerSerial>`
    + `<ds:X509IssuerName xmlns:ds="${DS}">${esc(wystawca)}</ds:X509IssuerName><ds:X509SerialNumber xmlns:ds="${DS}">${BigInt('0x' + cert.serialNumber)}</ds:X509SerialNumber></xades:IssuerSerial></xades:Cert></xades:SigningCertificate></xades:SignedSignatureProperties></xades:SignedProperties>`;
  const alg = klucz.asymmetricKeyType === 'ec' ? 'http://www.w3.org/2001/04/xmldsig-more#ecdsa-sha256' : 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256';
  const info = `<ds:SignedInfo xmlns:ds="${DS}"><ds:CanonicalizationMethod Algorithm="${C14}"></ds:CanonicalizationMethod><ds:SignatureMethod Algorithm="${alg}"></ds:SignatureMethod>`
    + `<ds:Reference URI=""><ds:Transforms><ds:Transform Algorithm="${DS}enveloped-signature"></ds:Transform><ds:Transform Algorithm="${C14}"></ds:Transform></ds:Transforms><ds:DigestMethod Algorithm="${S256}"></ds:DigestMethod><ds:DigestValue>${sha(dok)}</ds:DigestValue></ds:Reference>`
    + `<ds:Reference Type="http://uri.etsi.org/01903#SignedProperties" URI="#SignedProperties"><ds:Transforms><ds:Transform Algorithm="${C14}"></ds:Transform></ds:Transforms><ds:DigestMethod Algorithm="${S256}"></ds:DigestMethod><ds:DigestValue>${sha(wlasciwosci)}</ds:DigestValue></ds:Reference></ds:SignedInfo>`;
  return `<?xml version="1.0" encoding="utf-8"?>${wnetrze}<ds:Signature xmlns:ds="${DS}" Id="Signature">${info}<ds:SignatureValue>${podpisz(info, klucz).toString('base64')}</ds:SignatureValue>`
    + `<ds:KeyInfo><ds:X509Data><ds:X509Certificate>${cert.raw.toString('base64')}</ds:X509Certificate></ds:X509Data></ds:KeyInfo><ds:Object><xades:QualifyingProperties xmlns:xades="${XA}" Target="#Signature">${wlasciwosci}</xades:QualifyingProperties></ds:Object></ds:Signature></AuthTokenRequest>`;
}

const skrot = (xml) => sha(Buffer.from(xml, 'utf8'));
const naUrl = (b) => b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** KOD I: weryfikacja faktury. */
function linkFaktury(qrHost, nip, data, skrotB64) {
  const [r, m, d] = data.split('-');
  return `${qrHost}/invoice/${nip}/${d}-${m}-${r}/${naUrl(skrotB64)}`;
}
/** KOD II: tożsamość wystawcy (faktura offline). */
function linkCertyfikatu(qrHost, nip, skrotB64, { cert, klucz }) {
  const bez = `${qrHost.replace(/^https:\/\//, '')}/certificate/Nip/${nip}/${nip}/${cert.serialNumber}/${naUrl(skrotB64)}`;
  const p = klucz.asymmetricKeyType === 'ec' ? podpisz(bez, klucz)
    : crypto.sign('sha256', Buffer.from(bez), { key: klucz, padding: crypto.constants.RSA_PKCS1_PSS_PADDING, saltLength: 32 });
  return `https://${bez}/${b64url(p)}`;
}

/** Samopodpisana „pieczęć firmowa”. Przyjmuje ją wyłącznie środowisko TEST. */
function certyfikatTestowy(nip, nazwa) {
  const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const k = forge.pki.privateKeyFromPem(pem), c = forge.pki.createCertificate();
  c.publicKey = forge.pki.setRsaPublicKey(k.n, k.e);
  c.serialNumber = '01' + crypto.randomBytes(8).toString('hex');
  c.validity.notBefore = new Date(Date.now() - 3600e3);
  c.validity.notAfter = new Date(Date.now() + 365 * 864e5);
  const u = forge.asn1.Type.UTF8;
  const kto = [ // forge sam zapisuje UTF-8, więc nazwa idzie tu bez kodowania
    { type: '2.5.4.10', value: nazwa, valueTagClass: u },
    { type: '2.5.4.97', value: 'VATPL-' + nip, valueTagClass: u },
    { type: '2.5.4.3', value: ('TEST ' + nazwa).slice(0, 60), valueTagClass: u },
    { type: '2.5.4.6', value: 'PL' },
  ];
  c.setSubject(kto); c.setIssuer(kto);
  c.sign(k, forge.md.sha256.create());
  return { cert: forge.pki.certificateToPem(c), klucz: pem };
}

module.exports = { wczytaj, opis, zadanieLogowania, skrot, linkFaktury, linkCertyfikatu, certyfikatTestowy };
