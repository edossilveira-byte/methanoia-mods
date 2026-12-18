import { app, safeStorage } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import { Auth } from 'msmc'

const arquivo = () => path.join(app.getPath('userData'), 'conta.bin')

export async function entrar() {
  const auth = new Auth('select_account')

  // tenta usar o login guardado; se não der, abre a janela da Microsoft
  const salvo = await fs
    .readFile(arquivo())
    .then((dados) => safeStorage.decryptString(dados))
    .catch(() => null)
  const lembrado = salvo ? await auth.refresh(salvo).catch(() => null) : null
  const xbox = lembrado ?? (await auth.launch('electron'))

  const conta = await xbox.getMinecraft()
  if (!conta.profile) throw new Error('Essa conta não tem o Minecraft Java.')

  // guarda só o código de renovação, criptografado (nunca a senha)
  if (safeStorage.isEncryptionAvailable()) {
    await fs.writeFile(arquivo(), safeStorage.encryptString(xbox.save()))
  }
  return conta
}
