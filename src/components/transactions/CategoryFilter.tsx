import type { Category } from '@/lib/domain'
import { useT } from '@/i18n'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

/** One headed group of the dropdown (e.g. the expense or income categories). */
export interface CategoryFilterGroup {
  kind: 'expense' | 'income'
  label: string
  categories: Array<Category>
}

interface CategoryFilterProps {
  categories?: Array<Category>
  value: string | null
  onChange: (value: string) => void
  /** When given, the options are these headed groups instead of `categories`. */
  groups?: ReadonlyArray<CategoryFilterGroup>
}

function CategoryItem({ category }: { category: Category }) {
  return (
    <SelectItem value={category.id}>
      <div className="flex items-center gap-2">
        {category.icon && (
          <span className="w-4 text-center">{category.icon}</span>
        )}
        <span>{category.name}</span>
      </div>
    </SelectItem>
  )
}

export function CategoryFilter({
  categories = [],
  value,
  onChange,
  groups,
}: CategoryFilterProps) {
  const { t } = useT()
  return (
    <div className="flex items-center gap-3">
      <Label
        htmlFor="category-filter"
        className="text-sm font-medium text-muted-foreground whitespace-nowrap"
      >
        {t('transactions.filterBy')}
      </Label>
      <Select value={value || 'all'} onValueChange={onChange}>
        <SelectTrigger id="category-filter" className="w-[180px] h-9">
          <SelectValue placeholder={t('transactions.allCategories')} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t('transactions.allCategories')}</SelectItem>
          {groups === undefined
            ? categories.map((cat) => <CategoryItem key={cat.id} category={cat} />)
            : groups.map((group) => (
                <SelectGroup
                  key={group.kind}
                  data-testid={`category-filter-group-${group.kind}`}
                >
                  <SelectLabel>{group.label}</SelectLabel>
                  {group.categories.map((cat) => (
                    <CategoryItem key={cat.id} category={cat} />
                  ))}
                </SelectGroup>
              ))}
        </SelectContent>
      </Select>
    </div>
  )
}
