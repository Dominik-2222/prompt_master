import { api } from './catalog'
import type { Draft } from './catalog'

export type CvSuggestion = Pick<Draft, 'name' | 'city' | 'contact' | 'title' | 'description' | 'availability' | 'experience_years' | 'tags'>

export const cvExtensions = '.pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp'

export function validateCv(file: File) {
  const extension = file.name.toLowerCase().match(/\.[^.]+$/)?.[0]
  if (!extension || !cvExtensions.split(',').includes(extension)) {
    throw new Error('Wybierz CV w formacie PDF, DOCX, TXT, MD, PNG, JPG lub WebP.')
  }
  if (!file.size || file.size > 10 * 1024 * 1024) throw new Error('Wybierz plik o rozmiarze do 10 MB.')
}

export async function analyzeCv(file: File, signal?: AbortSignal): Promise<CvSuggestion> {
  validateCv(file)
  const content = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '')
    reader.onerror = () => reject(new Error('Nie można odczytać CV.'))
    reader.readAsDataURL(file)
  })
  return api<CvSuggestion>('cv', 'POST', { filename: file.name, content }, signal)
}
