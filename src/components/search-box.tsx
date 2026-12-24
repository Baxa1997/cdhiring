import { Search } from 'lucide-react'
import { Input } from './ui'

export const SearchBox = ({ label, placeholder, value, onChange }: { label: string; placeholder: string; value: string; onChange: (v: string) => void }) => (
  <div className="relative w-full sm:w-72">
    <Search className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" aria-hidden />
    <Input type="search" enterKeyHint="search" autoComplete="off" aria-label={label} placeholder={placeholder} className="bg-panel pl-10" value={value} onChange={(e) => onChange(e.target.value)} />
  </div>
)
