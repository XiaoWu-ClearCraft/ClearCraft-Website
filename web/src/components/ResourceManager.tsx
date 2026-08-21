import { Card } from '@heroui/react'
import PageHeader from './PageHeader'
import FileManager from './FileManager'

export default function ResourceManager() {
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="资源文件管理" />
      <Card>
        <Card.Content className="gap-2">
          <p className="text-sm text-neutral-500">
            管理资源站（resource.clearcraft.cn）的文件。可为文件/文件夹设置访问权限。
          </p>
          <FileManager root="resource" />
        </Card.Content>
      </Card>
    </div>
  )
}
