# Test-only key

`ksef-test-key.pem` and `ksef-test-cert.pem` are a self-signed RSA-2048 key pair made for the
KSeF client tests (`tests/clearance.test.ts`): the mock KSeF server publishes the certificate
and decrypts what the client encrypts with it. They are not KSeF certificates, protect nothing,
and must never be used for anything else. Regenerate with:

```bash
openssl req -x509 -newkey rsa:2048 -sha256 -days 3650 -nodes -subj "/CN=eu-einvoice KSeF test key" \
  -keyout ksef-test-key.pem -out ksef-test-cert.pem
```
